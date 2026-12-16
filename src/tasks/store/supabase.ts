import type { SupabaseClient } from '@supabase/supabase-js';
import type { Area, Day, Entry, Kind, Occurrence, OccurrenceStatus, Project, Snapshot } from '../types';
import type { Change } from '../actions';
import { AREA_IN_USE, type Store } from './store';

// Row shapes as written to the database. user_id and created_at are filled
// by column defaults and ignored on read.
export interface AreaRow { id: string; name: string; position: number }
export interface ProjectRow { id: string; area_id: string; name: string; position: number; archived: boolean }
export interface EntryRow {
  id: string; project_id: string; kind: Kind; text: string; note: string | null;
  start_day: Day; end_day: Day | null; day_time: string | null; hard: boolean;
  closed_on: Day | null; repeat_weekdays: number[] | null; repeat_until: Day | null;
  in_calendar: boolean | null;
}
export interface OccurrenceRow { entry_id: string; day: Day; status: OccurrenceStatus }

export function areaToRow(a: Area): AreaRow {
  return { id: a.id, name: a.name, position: a.position };
}
export function rowToArea(r: AreaRow): Area {
  return { id: r.id, name: r.name, position: r.position };
}

export function projectToRow(p: Project): ProjectRow {
  return { id: p.id, area_id: p.areaId, name: p.name, position: p.position, archived: p.archived };
}
export function rowToProject(r: ProjectRow): Project {
  return { id: r.id, areaId: r.area_id, name: r.name, position: r.position, archived: r.archived };
}

export function entryToRow(e: Entry): EntryRow {
  return {
    id: e.id,
    project_id: e.projectId,
    kind: e.kind,
    text: e.text,
    note: e.note,
    start_day: e.start,
    end_day: e.end,
    day_time: e.time,
    hard: e.hard,
    closed_on: e.closedOn,
    repeat_weekdays: e.repeat ? [...e.repeat.weekdays] : null,
    repeat_until: e.repeat ? e.repeat.until : null,
    in_calendar: e.calendar ?? null,
  };
}
export function rowToEntry(r: EntryRow): Entry {
  return {
    id: r.id,
    projectId: r.project_id,
    kind: r.kind,
    text: r.text,
    note: r.note,
    start: r.start_day,
    end: r.end_day,
    // Postgres returns time as 'HH:MM:SS'.
    time: r.day_time === null ? null : r.day_time.slice(0, 5),
    hard: r.hard,
    closedOn: r.closed_on,
    repeat:
      r.repeat_weekdays !== null && r.repeat_until !== null
        ? { weekdays: [...r.repeat_weekdays], until: r.repeat_until }
        : null,
    // Left off when null, so entries without an override compare equal to ones never given one.
    ...(r.in_calendar === true || r.in_calendar === false ? { calendar: r.in_calendar } : {}),
  };
}

export function occurrenceToRow(o: Occurrence): OccurrenceRow {
  return { entry_id: o.entryId, day: o.day, status: o.status };
}
export function rowToOccurrence(r: OccurrenceRow): Occurrence {
  return { entryId: r.entry_id, day: r.day, status: r.status };
}

type Result<T> = { data: T | null; error: { message: string } | null };

async function run<T>(query: PromiseLike<Result<T>>): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

// PostgREST caps a response at 1000 rows, so load reads each table in pages.
const PAGE = 1000;

/** Store backed by Supabase tables; row-level security scopes every query to the signed-in owner. */
export function supabaseStore(client: SupabaseClient): Store {
  // Reads every row of a table, page by page, in a stable unique order.
  async function selectAll<T>(table: string, orderBy: [string, string]): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const page =
        (await run<T[]>(
          client.from(table).select('*').order(orderBy[0]).order(orderBy[1]).range(from, from + PAGE - 1),
        )) ?? [];
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  }

  return {
    async load(): Promise<Snapshot> {
      const [areas, projects, entries, occurrences] = await Promise.all([
        selectAll<AreaRow>('areas', ['position', 'id']),
        selectAll<ProjectRow>('projects', ['position', 'id']),
        selectAll<EntryRow>('entries', ['start_day', 'id']),
        selectAll<OccurrenceRow>('occurrences', ['entry_id', 'day']),
      ]);
      return {
        areas: areas.map(rowToArea),
        projects: projects.map(rowToProject),
        entries: entries.map(rowToEntry),
        occurrences: occurrences.map(rowToOccurrence),
      };
    },

    async saveAreas(areas: Area[]): Promise<void> {
      if (areas.length === 0) return;
      await run(client.from('areas').upsert(areas.map(areaToRow)));
    },

    async saveProjects(projects: Project[]): Promise<void> {
      if (projects.length === 0) return;
      await run(client.from('projects').upsert(projects.map(projectToRow)));
    },

    // The database also refuses (projects.area_id has no cascade); checking first gives a clear message.
    async deleteArea(id: string): Promise<void> {
      const used = await run<{ id: string }[]>(client.from('projects').select('id').eq('area_id', id).limit(1));
      if (used && used.length > 0) throw new Error(AREA_IN_USE);
      await run(client.from('areas').delete().eq('id', id));
    },

    // entries.project_id has no cascade, so the entries go first (their occurrences cascade).
    async deleteProject(id: string): Promise<void> {
      await run(client.from('entries').delete().eq('project_id', id));
      await run(client.from('projects').delete().eq('id', id));
    },

    // Same order as applyChange in actions.ts.
    async apply(change: Change): Promise<void> {
      const { deleteEntryIds, deleteOccurrences, entries, occurrences } = change;
      if (deleteEntryIds?.length) {
        // Occurrences of deleted entries go with them (on delete cascade).
        await run(client.from('entries').delete().in('id', deleteEntryIds));
      }
      if (deleteOccurrences?.length) {
        const filter = deleteOccurrences
          .map((o) => `and(entry_id.eq.${o.entryId},day.eq.${o.day})`)
          .join(',');
        await run(client.from('occurrences').delete().or(filter));
      }
      if (entries?.length) {
        await run(client.from('entries').upsert(entries.map(entryToRow)));
      }
      if (occurrences?.length) {
        await run(client.from('occurrences').upsert(occurrences.map(occurrenceToRow)));
      }
    },
  };
}
