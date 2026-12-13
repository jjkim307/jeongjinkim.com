import type { Area, Day, Entry, Project, Snapshot } from './types';
import { addDays, diffDays } from './dates';
import { occurrenceDays } from './repeat';
import { anchorDay } from './today';

export type BarKind = 'todo' | 'waiting' | 'date' | 'deadline';
export interface Bar { entryId: string; kind: BarKind; col: number; span: number; label: string; done: boolean; clippedStart: boolean; clippedEnd: boolean; lane: number }
export interface Row { area: Area; project: Project; bars: Bar[]; lanes: number }

// Day strings are YYYY-MM-DD, so plain string comparison orders them.
const later = (a: Day, b: Day): Day => (a > b ? a : b);

function cmp(a: string | number, b: string | number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

type Unplaced = Omit<Bar, 'lane'>;

// A day range [first, last] clipped to the window, or null if none of it is visible.
function clip(entry: Entry, kind: BarKind, first: Day, last: Day, done: boolean, from: Day, days: number): Unplaced | null {
  if (last < first) return null;
  const a = diffDays(first, from);
  const b = diffDays(last, from);
  if (b < 0 || a > days - 1) return null;
  const col = Math.max(a, 0);
  const end = Math.min(b, days - 1);
  return {
    entryId: entry.id, kind, col, span: end - col + 1, label: entry.text, done,
    clippedStart: a < 0, clippedEnd: b > days - 1,
  };
}

// Bars of one entry, split into groups; the bars of a group always share a lane.
function entryGroups(s: Snapshot, entry: Entry, from: Day, days: number, today: Day): Unplaced[][] {
  const groups: Unplaced[][] = [];
  const push = (bars: (Unplaced | null)[]) => {
    const kept = bars.filter((b): b is Unplaced => b !== null);
    if (kept.length > 0) groups.push(kept);
  };

  if (entry.repeat) {
    const status = new Map(s.occurrences.filter((o) => o.entryId === entry.id).map((o) => [o.day, o.status]));
    const kind: BarKind = entry.hard ? 'deadline' : entry.kind === 'date' ? 'date' : 'todo';
    for (const day of occurrenceDays(entry, from, addDays(from, days - 1))) {
      if (status.get(day) === 'replaced') continue;
      push([clip(entry, kind, day, day, status.get(day) === 'done', from, days)]);
    }
    return groups;
  }

  const closed = entry.closedOn !== null;
  if (entry.kind === 'date') {
    push([clip(entry, entry.hard ? 'deadline' : 'date', entry.start, entry.start, closed, from, days)]);
  } else if (entry.kind === 'waiting') {
    const last = closed ? entry.closedOn! : later(entry.end ?? today, today);
    push([clip(entry, 'waiting', entry.start, last, closed, from, days)]);
  } else {
    const last = closed ? entry.closedOn! : later(entry.end ?? entry.start, today);
    if (!entry.hard || closed) {
      push([clip(entry, 'todo', entry.start, last, closed, from, days)]);
    } else {
      // Open hard to-do: the to-do bar stops the day before the deadline bar.
      // If the to-do runs past its deadline, the overdue days after it form a
      // second to-do bar in the same lane.
      const anchor = anchorDay(entry);
      push([
        clip(entry, 'todo', entry.start, addDays(anchor, -1), false, from, days),
        clip(entry, 'deadline', anchor, anchor, false, from, days),
        clip(entry, 'todo', addDays(anchor, 1), last, false, from, days),
      ]);
    }
  }
  return groups;
}

// Groups go in order of first column, then entry id, each into the lowest
// lane whose columns are all free.
function placeBars(groups: Unplaced[][], days: number): { bars: Bar[]; lanes: number } {
  const sorted = groups
    .map((g) => [...g].sort((x, y) => x.col - y.col))
    .sort((x, y) => x[0].col - y[0].col || cmp(x[0].entryId, y[0].entryId));
  const used: boolean[][] = [];
  const bars: Bar[] = [];
  for (const group of sorted) {
    let lane = 0;
    const fits = (l: number) =>
      group.every((b) => {
        for (let c = b.col; c < b.col + b.span; c++) if (used[l]?.[c]) return false;
        return true;
      });
    while (!fits(lane)) lane++;
    used[lane] ??= Array<boolean>(days).fill(false);
    for (const b of group) {
      for (let c = b.col; c < b.col + b.span; c++) used[lane][c] = true;
      bars.push({ ...b, lane });
    }
  }
  bars.sort((x, y) => x.col - y.col || cmp(x.entryId, y.entryId));
  return { bars, lanes: used.length };
}

export function timelineRows(s: Snapshot, from: Day, days: number, today: Day): Row[] {
  const areas = new Map(s.areas.map((a) => [a.id, a]));
  const projects = s.projects
    .filter((p) => !p.archived && areas.has(p.areaId))
    .sort((x, y) => areas.get(x.areaId)!.position - areas.get(y.areaId)!.position || x.position - y.position);
  return projects.map((project) => {
    const groups = s.entries
      .filter((e) => e.projectId === project.id)
      .flatMap((e) => entryGroups(s, e, from, days, today));
    return { area: areas.get(project.areaId)!, project, ...placeBars(groups, days) };
  });
}
