import type { Area, Day, Entry, Project, Snapshot } from './types';
import { addDays, diffDays } from './dates';
import { occurrenceDays, outstanding } from './repeat';

export interface HardItem { entry: Entry; project: Project; due: Day; daysLeft: number } // negative = overdue
export interface TodoItem { entry: Entry; project: Project; done: boolean; missed: number; occurrenceDay: Day | null }
export interface WaitingItem { entry: Entry; project: Project; due: boolean }   // due: expected end is today or earlier

const HARD_WINDOW_DAYS = 14;

export function anchorDay(entry: Entry): Day {
  if (entry.kind === 'date') return entry.start;
  return entry.end ?? entry.start;
}

// Entries whose project exists and is not archived, paired with that project.
function live(s: Snapshot): { entry: Entry; project: Project }[] {
  const projects = new Map(s.projects.map((p) => [p.id, p]));
  const out: { entry: Entry; project: Project }[] = [];
  for (const entry of s.entries) {
    const project = projects.get(entry.projectId);
    if (project && !project.archived) out.push({ entry, project });
  }
  return out;
}

function cmp(a: string | number, b: string | number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// Area position, then project position, then start, then id.
function projectOrder(areas: Area[]) {
  const areaPos = new Map(areas.map((a) => [a.id, a.position]));
  return (x: { entry: Entry; project: Project }, y: { entry: Entry; project: Project }): number =>
    cmp(areaPos.get(x.project.areaId) ?? Infinity, areaPos.get(y.project.areaId) ?? Infinity) ||
    cmp(x.project.position, y.project.position) ||
    cmp(x.entry.start, y.entry.start) ||
    cmp(x.entry.id, y.entry.id);
}

function doneOn(s: Snapshot, entry: Entry, day: Day): boolean {
  return s.occurrences.some((o) => o.entryId === entry.id && o.day === day && o.status === 'done');
}

export function hardDeadlines(s: Snapshot, today: Day): HardItem[] {
  const limit = addDays(today, HARD_WINDOW_DAYS);
  const out: HardItem[] = [];
  for (const { entry, project } of live(s)) {
    if (!entry.hard || entry.kind === 'waiting' || entry.closedOn !== null) continue;
    let due: Day | undefined;
    if (entry.repeat) {
      due = outstanding(entry, s.occurrences, today)[0] ??
        occurrenceDays(entry, addDays(today, 1), limit)[0];
    } else {
      due = anchorDay(entry);
    }
    if (due === undefined || due > limit) continue;
    out.push({ entry, project, due, daysLeft: diffDays(due, today) });
  }
  return out.sort((a, b) => cmp(a.due, b.due) || cmp(a.entry.id, b.entry.id));
}

export function todosToday(s: Snapshot, today: Day): TodoItem[] {
  const out: TodoItem[] = [];
  for (const { entry, project } of live(s)) {
    if (entry.kind !== 'todo') continue;
    if (entry.repeat) {
      const open = outstanding(entry, s.occurrences, today);
      if (open.length > 0) {
        out.push({ entry, project, done: false, missed: open.length - 1, occurrenceDay: open[open.length - 1] });
      } else if (doneOn(s, entry, today)) {
        out.push({ entry, project, done: true, missed: 0, occurrenceDay: today });
      }
    } else if (entry.start <= today && (entry.closedOn === null || entry.closedOn === today)) {
      out.push({ entry, project, done: entry.closedOn === today, missed: 0, occurrenceDay: null });
    }
  }
  return out.sort(projectOrder(s.areas));
}

// Ordered by time (all-day first), then the to-do order.
export function datesToday(s: Snapshot, today: Day): TodoItem[] {
  const out: TodoItem[] = [];
  for (const { entry, project } of live(s)) {
    if (entry.kind !== 'date') continue;
    if (entry.repeat) {
      if (occurrenceDays(entry, today, today).length === 0) continue;
      out.push({ entry, project, done: doneOn(s, entry, today), missed: 0, occurrenceDay: today });
    } else if (entry.start === today) {
      out.push({ entry, project, done: entry.closedOn !== null, missed: 0, occurrenceDay: null });
    }
  }
  const byProject = projectOrder(s.areas);
  return out.sort((a, b) => cmp(a.entry.time ?? '', b.entry.time ?? '') || byProject(a, b));
}

export function waitingNow(s: Snapshot, today: Day): WaitingItem[] {
  const out: WaitingItem[] = [];
  for (const { entry, project } of live(s)) {
    if (entry.kind !== 'waiting' || entry.start > today || entry.closedOn !== null) continue;
    out.push({ entry, project, due: entry.end !== null && entry.end <= today });
  }
  return out.sort((a, b) =>
    cmp(Number(b.due), Number(a.due)) || cmp(a.entry.start, b.entry.start) || cmp(a.entry.id, b.entry.id));
}
