// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Area, Entry, Occurrence, Project } from '../types';
import {
  areaToRow,
  entryToRow,
  occurrenceToRow,
  projectToRow,
  rowToArea,
  rowToEntry,
  rowToOccurrence,
  rowToProject,
  supabaseStore,
  type EntryRow,
} from './supabase';
import { demoAuth, supabaseAuth } from '../auth';

const base: Entry = {
  id: '00000000-0000-4000-8000-000000000001',
  projectId: '00000000-0000-4000-8000-0000000000p1',
  kind: 'todo',
  text: 'Draft Paper A outline',
  note: null,
  start: '2026-12-01',
  end: '2026-12-04',
  time: null,
  hard: false,
  closedOn: null,
  repeat: null,
};
const plainTodo: Entry = { ...base, note: 'Sample note', hard: true, closedOn: '2026-12-03' };
const repeatingDate: Entry = {
  ...base,
  id: '00000000-0000-4000-8000-000000000002',
  kind: 'date',
  text: 'Course 101 lecture',
  end: null,
  time: '14:00',
  repeat: { weekdays: [2], until: '2026-12-22' },
};
const waitingOpen: Entry = {
  ...base,
  id: '00000000-0000-4000-8000-000000000003',
  kind: 'waiting',
  text: 'Coauthor comments on Paper A',
  end: null,
};
const AREA: Area = { id: 'a1', name: 'Research', position: 2 };
const PROJECT: Project = { id: 'p1', areaId: 'a1', name: 'Paper A', position: 1, archived: true };
const OCC: Occurrence = { entryId: repeatingDate.id, day: '2026-12-08', status: 'done' };

describe('calendar override mapping', () => {
  it('round-trips true and false, and leaves the field off when null', async () => {
    const { entryToRow, rowToEntry } = await import('./supabase');
    const e = { id: 'x', projectId: 'p1', kind: 'todo' as const, text: 't', note: null, start: '2026-12-01', end: null, time: null, hard: false, closedOn: null, repeat: null };
    expect(rowToEntry(entryToRow({ ...e, calendar: true })).calendar).toBe(true);
    expect(rowToEntry(entryToRow({ ...e, calendar: false })).calendar).toBe(false);
    expect(entryToRow(e).in_calendar).toBeNull();
    expect('calendar' in rowToEntry(entryToRow(e))).toBe(false);
  });
});

describe('mappers', () => {
  it('round-trips entries', () => {
    for (const e of [plainTodo, repeatingDate, waitingOpen]) {
      expect(rowToEntry(entryToRow(e))).toEqual(e);
    }
  });

  it('writes snake_case columns, repeat split into two columns', () => {
    expect(entryToRow(repeatingDate)).toEqual({
      id: repeatingDate.id,
      project_id: repeatingDate.projectId,
      kind: 'date',
      text: 'Course 101 lecture',
      note: null,
      start_day: '2026-12-01',
      end_day: null,
      day_time: '14:00',
      hard: false,
      closed_on: null,
      repeat_weekdays: [2],
      repeat_until: '2026-12-22',
      in_calendar: null,
    });
    const plain = entryToRow(plainTodo);
    expect(plain.repeat_weekdays).toBeNull();
    expect(plain.repeat_until).toBeNull();
  });

  it('maps a Postgres time back to HH:MM', () => {
    const row: EntryRow = { ...entryToRow(repeatingDate), day_time: '14:00:00' };
    expect(rowToEntry(row).time).toBe('14:00');
  });

  it('round-trips areas, projects, and occurrences', () => {
    expect(areaToRow(AREA)).toEqual({ id: 'a1', name: 'Research', position: 2 });
    expect(rowToArea(areaToRow(AREA))).toEqual(AREA);
    expect(projectToRow(PROJECT)).toEqual({ id: 'p1', area_id: 'a1', name: 'Paper A', position: 1, archived: true });
    expect(rowToProject(projectToRow(PROJECT))).toEqual(PROJECT);
    expect(occurrenceToRow(OCC)).toEqual({ entry_id: OCC.entryId, day: '2026-12-08', status: 'done' });
    expect(rowToOccurrence(occurrenceToRow(OCC))).toEqual(OCC);
  });

  it('ignores extra database columns such as user_id', () => {
    const row = { ...areaToRow(AREA), user_id: 'u1', created_at: '2026-12-01T00:00:00Z' };
    expect(rowToArea(row)).toEqual(AREA);
  });
});

// A hand-written fake of the query-builder chain supabaseStore uses.
type Call = { table: string; op: string; args: unknown[] };
function fakeClient(opts: { data?: Record<string, unknown[]>; failOn?: string } = {}) {
  const calls: Call[] = [];
  function result(key: string, data: unknown = null) {
    return opts.failOn === key
      ? { data: null, error: { message: `boom ${key}` } }
      : { data, error: null };
  }
  function builder(table: string, op: string, data: unknown) {
    let rows = data;
    const b = {
      range(from: number, to: number) {
        calls.push({ table, op: 'range', args: [from, to] });
        if (Array.isArray(data)) rows = data.slice(from, to + 1);
        return b;
      },
      order(col: string) {
        calls.push({ table, op: 'order', args: [col] });
        return b;
      },
      in(col: string, values: unknown[]) {
        calls.push({ table, op: 'in', args: [col, values] });
        return b;
      },
      or(filter: string) {
        calls.push({ table, op: 'or', args: [filter] });
        return b;
      },
      eq(col: string, value: unknown) {
        calls.push({ table, op: 'eq', args: [col, value] });
        if (Array.isArray(rows)) rows = rows.filter((r) => (r as Record<string, unknown>)[col] === value);
        return b;
      },
      limit(n: number) {
        calls.push({ table, op: 'limit', args: [n] });
        if (Array.isArray(rows)) rows = rows.slice(0, n);
        return b;
      },
      then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
        return Promise.resolve(result(`${table}.${op}`, rows)).then(resolve, reject);
      },
    };
    return b;
  }
  const client = {
    from(table: string) {
      return {
        select(cols: string) {
          calls.push({ table, op: 'select', args: [cols] });
          return builder(table, 'select', opts.data?.[table] ?? []);
        },
        upsert(rows: unknown[]) {
          calls.push({ table, op: 'upsert', args: [rows] });
          return builder(table, 'upsert', null);
        },
        delete() {
          calls.push({ table, op: 'delete', args: [] });
          return builder(table, 'delete', null);
        },
      };
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe('supabaseStore', () => {
  it('load selects all four tables, ordered, and maps rows', async () => {
    const { client, calls } = fakeClient({
      data: {
        areas: [{ ...areaToRow(AREA), user_id: 'u1' }],
        projects: [projectToRow(PROJECT)],
        entries: [{ ...entryToRow(repeatingDate), day_time: '14:00:00' }],
        occurrences: [occurrenceToRow(OCC)],
      },
    });
    const snap = await supabaseStore(client).load();
    expect(snap).toEqual({ areas: [AREA], projects: [PROJECT], entries: [repeatingDate], occurrences: [OCC] });
    expect(calls.filter((c) => c.op === 'select').map((c) => c.table).sort()).toEqual(
      ['areas', 'entries', 'occurrences', 'projects'],
    );
    expect(calls.filter((c) => c.op === 'order').map((c) => [c.table, c.args[0]])).toEqual(
      expect.arrayContaining([['areas', 'position'], ['projects', 'position'], ['entries', 'start_day']]),
    );
  });

  it('load pages each table in 1000-row pages with a stable unique order', async () => {
    const occs = Array.from({ length: 1001 }, (_, i) => ({
      entry_id: `e${String(i).padStart(4, '0')}`,
      day: '2026-12-08',
      status: 'done',
    }));
    const { client, calls } = fakeClient({ data: { occurrences: occs } });
    const snap = await supabaseStore(client).load();
    expect(snap.occurrences).toHaveLength(1001);
    expect(snap.occurrences[1000].entryId).toBe('e1000');
    const ranges = (t: string) => calls.filter((c) => c.table === t && c.op === 'range').map((c) => c.args);
    expect(ranges('occurrences')).toEqual([[0, 999], [1000, 1999]]);
    expect(ranges('areas')).toEqual([[0, 999]]);
    const orders = (t: string) =>
      calls.filter((c) => c.table === t && c.op === 'order').map((c) => c.args[0]).slice(0, 2);
    expect(orders('areas')).toEqual(['position', 'id']);
    expect(orders('projects')).toEqual(['position', 'id']);
    expect(orders('entries')).toEqual(['start_day', 'id']);
    expect(orders('occurrences')).toEqual(['entry_id', 'day']);
  });

  it('load rejects with the Supabase error message', async () => {
    const { client } = fakeClient({ failOn: 'entries.select' });
    await expect(supabaseStore(client).load()).rejects.toThrow('boom entries.select');
  });

  it('saveAreas and saveProjects upsert mapped rows', async () => {
    const { client, calls } = fakeClient();
    const store = supabaseStore(client);
    await store.saveAreas([AREA]);
    await store.saveProjects([PROJECT]);
    expect(calls).toEqual([
      { table: 'areas', op: 'upsert', args: [[areaToRow(AREA)]] },
      { table: 'projects', op: 'upsert', args: [[projectToRow(PROJECT)]] },
    ]);
  });

  it('saveAreas with an empty list makes no call', async () => {
    const { client, calls } = fakeClient();
    await supabaseStore(client).saveAreas([]);
    await supabaseStore(client).saveProjects([]);
    expect(calls).toEqual([]);
  });

  it('saveProjects rejects on error', async () => {
    const { client } = fakeClient({ failOn: 'projects.upsert' });
    await expect(supabaseStore(client).saveProjects([PROJECT])).rejects.toThrow('boom projects.upsert');
  });

  it('apply runs delete entries, delete occurrences, upsert entries, upsert occurrences, in order', async () => {
    const { client, calls } = fakeClient();
    await supabaseStore(client).apply({
      deleteEntryIds: ['e9'],
      deleteOccurrences: [
        { entryId: 'e1', day: '2026-12-08' },
        { entryId: 'e2', day: '2026-12-15' },
      ],
      entries: [plainTodo],
      occurrences: [OCC],
    });
    expect(calls).toEqual([
      { table: 'entries', op: 'delete', args: [] },
      { table: 'entries', op: 'in', args: ['id', ['e9']] },
      { table: 'occurrences', op: 'delete', args: [] },
      {
        table: 'occurrences',
        op: 'or',
        args: ['and(entry_id.eq.e1,day.eq.2026-12-08),and(entry_id.eq.e2,day.eq.2026-12-15)'],
      },
      { table: 'entries', op: 'upsert', args: [[entryToRow(plainTodo)]] },
      { table: 'occurrences', op: 'upsert', args: [[occurrenceToRow(OCC)]] },
    ]);
  });

  it('apply skips empty or absent lists', async () => {
    const { client, calls } = fakeClient();
    const store = supabaseStore(client);
    await store.apply({});
    await store.apply({ entries: [], occurrences: [], deleteEntryIds: [], deleteOccurrences: [] });
    expect(calls).toEqual([]);
    await store.apply({ occurrences: [OCC] });
    expect(calls.map((c) => `${c.table}.${c.op}`)).toEqual(['occurrences.upsert']);
  });

  it('apply stops at the first error and rejects with its message', async () => {
    const { client, calls } = fakeClient({ failOn: 'occurrences.delete' });
    await expect(
      supabaseStore(client).apply({
        deleteEntryIds: ['e9'],
        deleteOccurrences: [{ entryId: 'e1', day: '2026-12-08' }],
        entries: [plainTodo],
      }),
    ).rejects.toThrow('boom occurrences.delete');
    expect(calls.some((c) => c.op === 'upsert')).toBe(false);
  });
});

describe('supabaseStore.deleteArea', () => {
  it('checks for projects in the area, then deletes the area by id', async () => {
    const { client, calls } = fakeClient({ data: { projects: [projectToRow(PROJECT)] } });
    await supabaseStore(client).deleteArea('a2');
    expect(calls).toEqual([
      { table: 'projects', op: 'select', args: ['id'] },
      { table: 'projects', op: 'eq', args: ['area_id', 'a2'] },
      { table: 'projects', op: 'limit', args: [1] },
      { table: 'areas', op: 'delete', args: [] },
      { table: 'areas', op: 'eq', args: ['id', 'a2'] },
    ]);
  });

  it('rejects without deleting while a project references the area', async () => {
    const { client, calls } = fakeClient({ data: { projects: [projectToRow(PROJECT)] } });
    await expect(supabaseStore(client).deleteArea('a1')).rejects.toThrow('Category still has projects.');
    expect(calls.some((c) => c.op === 'delete')).toBe(false);
  });

  it('rejects with the Supabase error message when the delete fails', async () => {
    const { client } = fakeClient({ failOn: 'areas.delete' });
    await expect(supabaseStore(client).deleteArea('a1')).rejects.toThrow('boom areas.delete');
  });
});

describe('supabaseStore.deleteProject', () => {
  it('deletes the entries of the project first, then the project', async () => {
    const { client, calls } = fakeClient();
    await supabaseStore(client).deleteProject('p1');
    expect(calls).toEqual([
      { table: 'entries', op: 'delete', args: [] },
      { table: 'entries', op: 'eq', args: ['project_id', 'p1'] },
      { table: 'projects', op: 'delete', args: [] },
      { table: 'projects', op: 'eq', args: ['id', 'p1'] },
    ]);
  });

  it('stops before deleting the project when deleting its entries fails', async () => {
    const { client, calls } = fakeClient({ failOn: 'entries.delete' });
    await expect(supabaseStore(client).deleteProject('p1')).rejects.toThrow('boom entries.delete');
    expect(calls.some((c) => c.table === 'projects')).toBe(false);
  });
});

describe('core migration', () => {
  const sql = readFileSync(resolve(__dirname, '../../../supabase/migrations/0001_core.sql'), 'utf8');
  const tables = ['areas', 'projects', 'entries', 'occurrences'];

  it('limits every policy to signed-in users and revokes anon access', () => {
    for (const t of tables) {
      expect(sql).toMatch(new RegExp(`create policy owner_only on ${t}\\s+for all to authenticated\\s+using`));
      expect(sql).toContain(`revoke all on ${t} from anon;`);
    }
  });

  it('refuses to delete an area that projects still reference (no cascade)', () => {
    expect(sql).toMatch(/area_id uuid not null references areas(,| on delete (restrict|no action))/);
  });
});

describe('auth', () => {
  it('demoAuth is always signed in', async () => {
    const auth = demoAuth();
    const seen: boolean[] = [];
    const off = auth.onChange((s) => seen.push(s));
    expect(seen).toEqual([true]);
    expect(await auth.signIn('x@example.com', 'pw')).toBeNull();
    await auth.signOut();
    off();
  });

  it('supabaseAuth returns the sign-in error message or null, and reports session changes', async () => {
    let listener: ((event: string, session: unknown) => void) | null = null;
    let unsubscribed = false;
    const client = {
      auth: {
        signInWithPassword: async ({ password }: { email: string; password: string }) =>
          password === 'right'
            ? { data: {}, error: null }
            : { data: {}, error: { message: 'Invalid login credentials' } },
        signOut: async () => ({ error: null }),
        onAuthStateChange(cb: (event: string, session: unknown) => void) {
          listener = cb;
          return { data: { subscription: { unsubscribe: () => (unsubscribed = true) } } };
        },
      },
    } as unknown as SupabaseClient;
    const auth = supabaseAuth(client);
    expect(await auth.signIn('owner@example.com', 'wrong')).toBe('Invalid login credentials');
    expect(await auth.signIn('owner@example.com', 'right')).toBeNull();
    const seen: boolean[] = [];
    const off = auth.onChange((s) => seen.push(s));
    listener!('SIGNED_IN', { user: {} });
    listener!('SIGNED_OUT', null);
    expect(seen).toEqual([true, false]);
    off();
    expect(unsubscribed).toBe(true);
  });
});
