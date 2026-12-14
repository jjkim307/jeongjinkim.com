// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { timelineRows, type Bar, type Row } from './timeline';
import type { Entry, Occurrence, Snapshot } from './types';

const FROM = '2026-12-13';
const DAYS = 14;
const T = '2026-12-13';

function entry(partial: Partial<Entry> & Pick<Entry, 'id' | 'kind' | 'start'>): Entry {
  return {
    projectId: 'p1',
    text: `Sample ${partial.id}`,
    note: null,
    end: null,
    time: null,
    hard: false,
    closedOn: null,
    repeat: null,
    ...partial,
  };
}

function snap(entries: Entry[], occurrences: Occurrence[] = []): Snapshot {
  return {
    areas: [
      { id: 'a2', name: 'Teaching', position: 1 },
      { id: 'a1', name: 'Research', position: 0 },
    ],
    projects: [
      { id: 'p2', areaId: 'a2', name: 'Course 101', position: 0, archived: false },
      { id: 'p4', areaId: 'a1', name: 'Paper B', position: 1, archived: false },
      { id: 'p1', areaId: 'a1', name: 'Paper A', position: 0, archived: false },
      { id: 'p3', areaId: 'a1', name: 'Paper Z', position: 2, archived: true },
    ],
    entries,
    occurrences,
  };
}

function rowOf(rows: Row[], projectId: string): Row {
  const row = rows.find((r) => r.project.id === projectId);
  if (!row) throw new Error(`no row for ${projectId}`);
  return row;
}

function barsOf(entries: Entry[], occurrences: Occurrence[] = []): Bar[] {
  return rowOf(timelineRows(snap(entries, occurrences), FROM, DAYS, T), 'p1').bars;
}

describe('timelineRows', () => {
  it('gives one row per non-archived project, by area then project position, including empty ones', () => {
    const rows = timelineRows(snap([]), FROM, DAYS, T);
    expect(rows.map((r) => r.project.id)).toEqual(['p1', 'p4', 'p2']);
    expect(rows.map((r) => r.area.id)).toEqual(['a1', 'a1', 'a2']);
    expect(rows.every((r) => r.bars.length === 0 && r.lanes === 0)).toBe(true);
  });

  it('gives the archived project no row and ignores its entries', () => {
    const rows = timelineRows(snap([entry({ id: 'x', projectId: 'p3', kind: 'todo', start: '2026-12-14' })]), FROM, DAYS, T);
    expect(rows.find((r) => r.project.id === 'p3')).toBeUndefined();
    expect(rows.flatMap((r) => r.bars)).toEqual([]);
  });

  it('clips an open to-do that started before the window at its planned end', () => {
    const [bar] = barsOf([entry({ id: 't', kind: 'todo', start: '2026-12-09', end: '2026-12-15' })]);
    expect(bar).toEqual({
      entryId: 't', kind: 'todo', col: 0, span: 3, label: 'Sample t', done: false,
      clippedStart: true, clippedEnd: false, lane: 0,
    });
  });

  it('extends a running-over open to-do to today', () => {
    const [bar] = barsOf([entry({ id: 't', kind: 'todo', start: '2026-12-09', end: '2026-12-10' })]);
    expect(bar).toMatchObject({ kind: 'todo', col: 0, span: 1, clippedStart: true, clippedEnd: false });
  });

  it('ends a closed to-do on its closed day and marks it done', () => {
    const [bar] = barsOf([entry({ id: 't', kind: 'todo', start: '2026-12-12', end: '2026-12-20', closedOn: '2026-12-15' })]);
    expect(bar).toMatchObject({ kind: 'todo', col: 0, span: 3, done: true, clippedStart: true });
  });

  it('draws an open hard to-do as a to-do bar plus a deadline bar on its anchor day, in one lane', () => {
    const bars = barsOf([entry({ id: 'h', kind: 'todo', start: '2026-12-09', end: '2026-12-18', hard: true })]);
    expect(bars).toEqual([
      { entryId: 'h', kind: 'todo', col: 0, span: 5, label: 'Sample h', done: false, clippedStart: true, clippedEnd: false, lane: 0 },
      { entryId: 'h', kind: 'deadline', col: 5, span: 1, label: 'Sample h', done: false, clippedStart: false, clippedEnd: false, lane: 0 },
    ]);
  });

  it('draws only the deadline bar when that is the hard to-do\'s only visible column', () => {
    const bars = barsOf([entry({ id: 'h', kind: 'todo', start: '2026-12-09', end: '2026-12-13', hard: true })]);
    expect(bars).toEqual([
      { entryId: 'h', kind: 'deadline', col: 0, span: 1, label: 'Sample h', done: false, clippedStart: false, clippedEnd: false, lane: 0 },
    ]);
  });

  it('keeps an overdue open hard to-do visible from the day after its deadline to today', () => {
    const bars = barsOf([entry({ id: 'h', kind: 'todo', start: '2026-12-05', end: '2026-12-10', hard: true })]);
    expect(bars).toEqual([
      { entryId: 'h', kind: 'todo', col: 0, span: 1, label: 'Sample h', done: false, clippedStart: true, clippedEnd: false, lane: 0 },
    ]);
  });

  it('draws a closed hard to-do as a done to-do bar with no deadline bar', () => {
    const bars = barsOf([entry({ id: 'h', kind: 'todo', start: '2026-12-13', end: '2026-12-18', hard: true, closedOn: '2026-12-15' })]);
    expect(bars).toEqual([
      { entryId: 'h', kind: 'todo', col: 0, span: 3, label: 'Sample h', done: true, clippedStart: false, clippedEnd: false, lane: 0 },
    ]);
  });

  it('draws a plain date as one date column', () => {
    const [bar] = barsOf([entry({ id: 'd', kind: 'date', start: '2026-12-16' })]);
    expect(bar).toMatchObject({ kind: 'date', col: 3, span: 1, done: false });
  });

  it('draws a hard date as a single deadline bar, done when closed', () => {
    const bars = barsOf([
      entry({ id: 'd1', kind: 'date', start: '2026-12-16', hard: true }),
      entry({ id: 'd2', kind: 'date', start: '2026-12-17', hard: true, closedOn: '2026-12-17' }),
    ]);
    expect(bars.map((b) => [b.entryId, b.kind, b.col, b.span, b.done])).toEqual([
      ['d1', 'deadline', 3, 1, false],
      ['d2', 'deadline', 4, 1, true],
    ]);
  });

  it('runs an open waiting entry to today when it has no end, else to the later of end and today', () => {
    const bars = barsOf([
      entry({ id: 'w1', kind: 'waiting', start: '2026-12-01' }),
      entry({ id: 'w2', kind: 'waiting', start: '2026-12-01', end: '2026-12-20' }),
      entry({ id: 'w3', kind: 'waiting', start: '2026-12-01', end: '2026-12-05' }),
    ]);
    expect(bars.map((b) => [b.entryId, b.kind, b.col, b.span, b.clippedStart])).toEqual([
      ['w1', 'waiting', 0, 1, true],
      ['w2', 'waiting', 0, 8, true],
      ['w3', 'waiting', 0, 1, true],
    ]);
  });

  it('ends a closed waiting entry on its closed day', () => {
    const [bar] = barsOf([entry({ id: 'w', kind: 'waiting', start: '2026-12-10', end: '2026-12-30', closedOn: '2026-12-14' })]);
    expect(bar).toMatchObject({ kind: 'waiting', col: 0, span: 2, done: true, clippedStart: true, clippedEnd: false });
  });

  it('cuts a bar that runs past the window at the last column', () => {
    const [bar] = barsOf([entry({ id: 't', kind: 'todo', start: '2026-12-20', end: '2027-01-15' })]);
    expect(bar).toMatchObject({ col: 7, span: 7, clippedStart: false, clippedEnd: true });
  });

  it('produces no bar for an entry entirely outside the window', () => {
    const bars = barsOf([
      entry({ id: 'past', kind: 'todo', start: '2026-12-01', end: '2026-12-05', closedOn: '2026-12-05' }),
      entry({ id: 'future', kind: 'date', start: '2026-12-27' }),
      entry({ id: 'pastDate', kind: 'date', start: '2026-12-12' }),
    ]);
    expect(bars).toEqual([]);
  });

  it('draws one span-1 bar per occurrence, done from Occurrence rows, none for replaced days', () => {
    const bars = barsOf(
      [
        // Sundays: 12/13, 12/20 in the window; 12/27 is past the window.
        entry({ id: 'r', kind: 'todo', start: '2026-12-06', repeat: { weekdays: [0], until: '2027-01-31' } }),
        // Wednesdays: 12/16, 12/23.
        entry({ id: 'rd', kind: 'date', start: '2026-12-02', repeat: { weekdays: [3], until: '2027-01-31' } }),
      ],
      [
        { entryId: 'r', day: '2026-12-13', status: 'done' },
        { entryId: 'rd', day: '2026-12-16', status: 'replaced' },
        { entryId: 'rd', day: '2026-12-23', status: 'missed' },
      ],
    );
    expect(bars.map((b) => [b.entryId, b.kind, b.col, b.span, b.done])).toEqual([
      ['r', 'todo', 0, 1, true],
      ['r', 'todo', 7, 1, false],
      ['rd', 'date', 10, 1, false],
    ]);
  });

  it('draws each occurrence of a repeating hard entry as a deadline bar', () => {
    const bars = barsOf([
      entry({ id: 'rh', kind: 'todo', start: '2026-12-01', hard: true, repeat: { weekdays: [2], until: '2026-12-22' } }),
      entry({ id: 'rhd', kind: 'date', start: '2026-12-01', hard: true, repeat: { weekdays: [5], until: '2026-12-18' } }),
    ]);
    expect(bars.map((b) => [b.entryId, b.kind, b.col])).toEqual([
      ['rh', 'deadline', 2],
      ['rhd', 'deadline', 5],
      ['rh', 'deadline', 9],
    ]);
  });

  it('puts overlapping bars in separate lanes, lowest free lane first, ordered by col then id', () => {
    const row = rowOf(
      timelineRows(
        snap([
          entry({ id: 'b', kind: 'todo', start: '2026-12-13', end: '2026-12-16' }),
          entry({ id: 'a', kind: 'todo', start: '2026-12-13', end: '2026-12-14' }),
          entry({ id: 'c', kind: 'date', start: '2026-12-15' }),
          entry({ id: 'd', kind: 'date', start: '2026-12-20' }),
        ]),
        FROM, DAYS, T,
      ),
      'p1',
    );
    expect(row.bars.map((b) => [b.entryId, b.col, b.lane])).toEqual([
      ['a', 0, 0],
      ['b', 0, 1],
      ['c', 2, 0],
      ['d', 7, 0],
    ]);
    expect(row.lanes).toBe(2);
  });

  it('keeps a to-do bar and its own deadline bar in the same lane', () => {
    const row = rowOf(
      timelineRows(
        snap([
          entry({ id: 'h', kind: 'todo', start: '2026-12-13', end: '2026-12-16', hard: true }),
          // Free in lane 0 at col 3 only if the deadline bar had moved; it must go to lane 1.
          entry({ id: 'g', kind: 'date', start: '2026-12-16' }),
        ]),
        FROM, DAYS, T,
      ),
      'p1',
    );
    expect(row.bars.map((b) => [b.entryId, b.kind, b.col, b.span, b.lane])).toEqual([
      ['h', 'todo', 0, 3, 0],
      ['g', 'date', 3, 1, 1],
      ['h', 'deadline', 3, 1, 0],
    ]);
    expect(row.lanes).toBe(2);
  });
});
