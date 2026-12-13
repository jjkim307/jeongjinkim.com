import type { Entry, Snapshot } from './types';

// Invented sample data for tests. Each call returns a fresh snapshot.
// Calendar: 2026-12-01 is a Tuesday; 2026-12-13 is a Sunday.

function entry(partial: Partial<Entry> & Pick<Entry, 'id' | 'projectId' | 'kind' | 'start'>): Entry {
  return {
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

const AREAS = [
  { id: 'a1', name: 'Research', position: 0 },
  { id: 'a2', name: 'Teaching', position: 1 },
];

const PROJECTS = [
  { id: 'p1', areaId: 'a1', name: 'Paper A', position: 0, archived: false },
  { id: 'p2', areaId: 'a2', name: 'Course 101', position: 0, archived: false },
  { id: 'p3', areaId: 'a1', name: 'Paper Z', position: 1, archived: true },
];

/** Today = 2026-12-13. Two areas, three projects (p3 archived). */
export function sampleSnapshot(): Snapshot {
  return {
    areas: AREAS.map((a) => ({ ...a })),
    projects: PROJECTS.map((p) => ({ ...p })),
    entries: [
      // Hard deadlines
      entry({ id: 'overdue', projectId: 'p1', kind: 'todo', start: '2026-12-05', end: '2026-12-10', hard: true }),
      entry({ id: 'grades', projectId: 'p2', kind: 'date', start: '2026-12-16', hard: true }),
      entry({ id: 'reviews', projectId: 'p1', kind: 'todo', start: '2026-12-14', end: '2026-12-18', hard: true }),
      entry({ id: 'farDate', projectId: 'p2', kind: 'date', start: '2026-12-28', hard: true }),
      entry({ id: 'hardClosed', projectId: 'p2', kind: 'todo', start: '2026-12-01', end: '2026-12-12', hard: true, closedOn: '2026-12-11' }),
      // To-dos
      entry({ id: 'carry', projectId: 'p1', kind: 'todo', start: '2026-12-09' }),
      entry({ id: 'doneYesterday', projectId: 'p1', kind: 'todo', start: '2026-12-10', closedOn: '2026-12-12' }),
      entry({ id: 'doneToday', projectId: 'p2', kind: 'todo', start: '2026-12-13', closedOn: '2026-12-13' }),
      entry({ id: 'later', projectId: 'p1', kind: 'todo', start: '2026-12-20' }),
      entry({ id: 'series', projectId: 'p1', kind: 'todo', start: '2026-12-01', repeat: { weekdays: [2], until: '2026-12-08' } }),
      entry({ id: 'seriesDoneToday', projectId: 'p2', kind: 'todo', start: '2026-12-06', repeat: { weekdays: [0], until: '2027-01-31' } }),
      entry({ id: 'seriesSettled', projectId: 'p2', kind: 'todo', start: '2026-12-07', repeat: { weekdays: [1], until: '2027-01-31' } }),
      // Dates
      entry({ id: 'meeting', projectId: 'p2', kind: 'date', start: '2026-12-13', time: '10:00' }),
      entry({ id: 'talk', projectId: 'p1', kind: 'date', start: '2026-12-13', closedOn: '2026-12-13' }),
      entry({ id: 'otherDay', projectId: 'p1', kind: 'date', start: '2026-12-14' }),
      entry({ id: 'seminar', projectId: 'p1', kind: 'date', start: '2026-12-06', time: '15:00', repeat: { weekdays: [0], until: '2027-01-31' } }),
      entry({ id: 'weekdayDate', projectId: 'p2', kind: 'date', start: '2026-12-01', repeat: { weekdays: [1, 2, 3, 4, 5], until: '2027-01-31' } }),
      // Waiting
      entry({ id: 'irb', projectId: 'p1', kind: 'waiting', start: '2026-12-01', end: '2026-12-12' }),
      entry({ id: 'coauthor', projectId: 'p2', kind: 'waiting', start: '2026-12-05', end: '2026-12-20' }),
      entry({ id: 'waitLater', projectId: 'p1', kind: 'waiting', start: '2026-12-15' }),
      entry({ id: 'waitClosed', projectId: 'p1', kind: 'waiting', start: '2026-12-01', closedOn: '2026-12-10' }),
      // Archived project, one entry per kind
      entry({ id: 'inArchived', projectId: 'p3', kind: 'todo', start: '2026-12-01', end: '2026-12-15', hard: true }),
      entry({ id: 'inArchivedDate', projectId: 'p3', kind: 'date', start: '2026-12-13', hard: true }),
      entry({ id: 'inArchivedWaiting', projectId: 'p3', kind: 'waiting', start: '2026-12-01', end: '2026-12-10' }),
    ],
    occurrences: [
      { entryId: 'series', day: '2026-12-01', status: 'done' },
      { entryId: 'seriesDoneToday', day: '2026-12-06', status: 'missed' },
      { entryId: 'seriesDoneToday', day: '2026-12-13', status: 'done' },
      { entryId: 'seriesSettled', day: '2026-12-07', status: 'done' },
      { entryId: 'seminar', day: '2026-12-06', status: 'done' },
      { entryId: 'seminar', day: '2026-12-13', status: 'done' },
    ],
  };
}

/** Today = 2026-12-16. Repeating entries, including hard ones. */
export function seriesSnapshot(): Snapshot {
  return {
    areas: AREAS.map((a) => ({ ...a })),
    projects: PROJECTS.map((p) => ({ ...p })),
    entries: [
      // Tuesdays; 12/01 done, 12/08 and 12/15 outstanding.
      entry({ id: 'series2', projectId: 'p1', kind: 'todo', start: '2026-12-01', hard: true, repeat: { weekdays: [2], until: '2027-01-31' } }),
      // Fridays, nothing outstanding; next occurrence 12/18.
      entry({ id: 'weeklyHard', projectId: 'p2', kind: 'date', start: '2026-12-04', hard: true, repeat: { weekdays: [5], until: '2027-01-31' } }),
      // Starts 2027-01-05, more than 14 days out.
      entry({ id: 'farSeries', projectId: 'p2', kind: 'date', start: '2027-01-05', hard: true, repeat: { weekdays: [2], until: '2027-02-28' } }),
    ],
    occurrences: [
      { entryId: 'series2', day: '2026-12-01', status: 'done' },
      { entryId: 'weeklyHard', day: '2026-12-04', status: 'done' },
      { entryId: 'weeklyHard', day: '2026-12-11', status: 'replaced' },
    ],
  };
}
