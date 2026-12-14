import type { Area, Day, Entry, Occurrence, Project, Snapshot } from '../types';
import { applyChange, removeProject, type Change } from '../actions';
import { addDays, weekday } from '../dates';
import { AREA_IN_USE, type Store } from './store';

function clone(s: Snapshot): Snapshot {
  return structuredClone(s);
}

function upsert<T extends { id: string }>(rows: T[], incoming: T[]): T[] {
  const out = [...rows];
  for (const r of incoming) {
    const i = out.findIndex((x) => x.id === r.id);
    if (i >= 0) out[i] = r;
    else out.push(r);
  }
  return out;
}

/** In-memory Store for tests and the local demo. failNext() makes the next write reject. */
export function memoryStore(initial?: Snapshot): Store & { failNext(): void } {
  let data: Snapshot = initial
    ? clone(initial)
    : { areas: [], projects: [], entries: [], occurrences: [] };
  let fail = false;

  function write(next: (s: Snapshot) => Snapshot): Promise<void> {
    if (fail) {
      fail = false;
      return Promise.reject(new Error('offline'));
    }
    try {
      data = clone(next(data));
    } catch (e) {
      return Promise.reject(e);
    }
    return Promise.resolve();
  }

  return {
    load: () => Promise.resolve(clone(data)),
    saveAreas: (areas: Area[]) => write((s) => ({ ...s, areas: upsert(s.areas, areas) })),
    saveProjects: (projects: Project[]) =>
      write((s) => ({ ...s, projects: upsert(s.projects, projects) })),
    apply: (change: Change) => write((s) => applyChange(s, change)),
    deleteArea: (id: string) =>
      write((s) => {
        if (s.projects.some((p) => p.areaId === id)) throw new Error(AREA_IN_USE);
        return { ...s, areas: s.areas.filter((a) => a.id !== id) };
      }),
    deleteProject: (id: string) => write((s) => removeProject(s, id)),
    failNext() {
      fail = true;
    },
  };
}

export const DEFAULT_AREAS: string[] = ['Research', 'Teaching', 'Service', 'Journal Review', 'SIOP'];

/** Invented sample data, dated relative to today so the demo always looks current. */
export function demoSnapshot(today: Day): Snapshot {
  const d = (n: number) => addDays(today, n);
  // The defaults plus an empty "Mentoring", so deleting a category can be tried.
  const areas: Area[] = [...DEFAULT_AREAS, 'Mentoring'].map((name, i) => ({ id: `demo-a${i + 1}`, name, position: i }));
  const projects: Project[] = [
    { id: 'demo-p1', areaId: 'demo-a1', name: 'Paper A', position: 0, archived: false },
    { id: 'demo-p2', areaId: 'demo-a1', name: 'Paper B', position: 1, archived: false },
    { id: 'demo-p3', areaId: 'demo-a2', name: 'Course 101', position: 0, archived: false },
    { id: 'demo-p4', areaId: 'demo-a3', name: 'Committee X', position: 0, archived: false },
    { id: 'demo-p5', areaId: 'demo-a4', name: 'Manuscript Reviews', position: 0, archived: false },
    { id: 'demo-p6', areaId: 'demo-a5', name: 'Symposium Proposal', position: 0, archived: false },
  ];
  const base = { note: null, end: null, time: null, hard: false, closedOn: null, repeat: null };
  const entries: Entry[] = [
    { ...base, id: 'demo-e1', projectId: 'demo-p1', kind: 'todo', text: 'Submit Paper A revision', start: d(-2), end: d(3), hard: true },
    { ...base, id: 'demo-e2', projectId: 'demo-p2', kind: 'todo', text: 'Draft Paper B method section', start: d(-4), end: d(-1) },
    { ...base, id: 'demo-e3', projectId: 'demo-p3', kind: 'todo', text: 'Post Week 10 slides', start: d(-1), end: d(0), closedOn: d(0) },
    { ...base, id: 'demo-e4', projectId: 'demo-p1', kind: 'waiting', text: 'Coauthor comments on Paper A', start: d(-6), end: d(0) },
    { ...base, id: 'demo-e5', projectId: 'demo-p4', kind: 'waiting', text: 'Committee X decision on budget', start: d(-10) },
    { ...base, id: 'demo-e6', projectId: 'demo-p4', kind: 'date', text: 'Committee X meeting', start: d(2), time: '14:00' },
    {
      ...base, id: 'demo-e7', projectId: 'demo-p3', kind: 'todo', text: 'Prepare Course 101 quiz', start: d(-21),
      repeat: { weekdays: [weekday(d(-21))], until: d(42) },
    },
    { ...base, id: 'demo-e8', projectId: 'demo-p5', kind: 'todo', text: 'Review Manuscript 1', start: d(0), end: d(5) },
    { ...base, id: 'demo-e9', projectId: 'demo-p3', kind: 'date', text: 'Course 101 final grades due', start: d(9), hard: true },
    { ...base, id: 'demo-e10', projectId: 'demo-p6', kind: 'todo', text: 'Outline symposium proposal', start: d(1), end: d(8) },
    { ...base, id: 'demo-e11', projectId: 'demo-p5', kind: 'waiting', text: 'Editor reply on Manuscript 2', start: d(-2), end: d(4) },
    { ...base, id: 'demo-e12', projectId: 'demo-p2', kind: 'date', text: 'Paper B data collection opens', start: d(12) },
  ];
  const occurrences: Occurrence[] = [-21, -14, -7].map((n) => ({ entryId: 'demo-e7', day: d(n), status: 'done' }));
  return { areas, projects, entries, occurrences };
}
