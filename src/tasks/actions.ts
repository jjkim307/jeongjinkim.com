import type { Day, Entry, Occurrence, Snapshot } from './types';
import { addDays } from './dates';
import { occurrenceDays, outstanding } from './repeat';

// Every function here is pure: it returns the rows to save and never
// mutates its inputs.

export interface Change {
  entries?: Entry[];
  occurrences?: Occurrence[];
  deleteEntryIds?: string[];
  deleteOccurrences?: { entryId: string; day: Day }[];
}

export function newId(): string {
  return crypto.randomUUID();
}

export function tick(entry: Entry, occs: Occurrence[], today: Day): Change {
  if (!entry.repeat) return { entries: [{ ...entry, closedOn: today }] };
  const days = outstanding(entry, occs, today);
  if (days.length === 0) return {};
  const last = days.length - 1;
  return {
    occurrences: days.map((day, i) => ({
      entryId: entry.id,
      day,
      status: i === last ? 'done' : 'missed',
    })),
  };
}

export function untick(entry: Entry, occs: Occurrence[], today: Day): Change {
  if (!entry.repeat) return { entries: [{ ...entry, closedOn: null }] };
  const status = new Map(occs.filter((o) => o.entryId === entry.id).map((o) => [o.day, o.status]));
  // Walk back over scheduled days; replaced days were never written by a tick.
  const days = occurrenceDays(entry, entry.start, today)
    .filter((d) => status.get(d) !== 'replaced')
    .reverse();
  if (days.length === 0 || status.get(days[0]) !== 'done') return {};
  const remove = [{ entryId: entry.id, day: days[0] }];
  for (const day of days.slice(1)) {
    if (status.get(day) !== 'missed') break;
    remove.push({ entryId: entry.id, day });
  }
  return { deleteOccurrences: remove };
}

export function followUp(waiting: Entry, today: Day, todoText: string): Change {
  const todo: Entry = {
    id: newId(),
    projectId: waiting.projectId,
    kind: 'todo',
    text: todoText,
    note: null,
    start: today,
    end: null,
    time: null,
    hard: false,
    closedOn: null,
    repeat: null,
  };
  return { entries: [{ ...waiting, closedOn: today }, todo] };
}

export function extendWaiting(waiting: Entry, newEnd: Day): Change {
  return { entries: [{ ...waiting, end: newEnd }] };
}

export function closeWaiting(waiting: Entry, today: Day): Change {
  return { entries: [{ ...waiting, closedOn: today }] };
}

// occs: the occurrence rows known so far; a day already done stays done.
export function editThisOccurrence(series: Entry, day: Day, edited: Entry, occs: Occurrence[]): Change {
  const wasDone = occs.some((o) => o.entryId === series.id && o.day === day && o.status === 'done');
  return {
    entries: [{ ...edited, id: newId(), repeat: null, closedOn: wasDone ? day : null }],
    occurrences: [{ entryId: series.id, day, status: 'replaced' }],
  };
}

// Rows of the old series on or after the split day move to the new series.
export function editThisAndLater(series: Entry, day: Day, edited: Entry, occs: Occurrence[]): Change {
  if (day === series.start) return { entries: [{ ...edited, id: series.id }] };
  const old: Entry = { ...series, repeat: { ...series.repeat!, until: addDays(day, -1) } };
  const next: Entry = {
    ...edited,
    id: newId(),
    start: day,
    closedOn: null,
    repeat: edited.repeat ? { ...edited.repeat, weekdays: [...edited.repeat.weekdays] } : null,
  };
  const moved = occs.filter((o) => o.entryId === series.id && o.day >= day);
  const change: Change = { entries: [old, next] };
  if (moved.length > 0) {
    change.deleteOccurrences = moved.map((o) => ({ entryId: o.entryId, day: o.day }));
    change.occurrences = moved.map((o) => ({ ...o, entryId: next.id }));
  }
  return change;
}

/** Hides one day of a repeating entry; the rest of the series stays. */
export function deleteThisOccurrence(series: Entry, day: Day): Change {
  return { occurrences: [{ entryId: series.id, day, status: 'replaced' }] };
}

/** Ends the series the day before; from its first day this deletes the whole series. */
export function deleteThisAndLater(series: Entry, day: Day, occs: Occurrence[]): Change {
  if (day <= series.start) return { deleteEntryIds: [series.id] };
  const change: Change = { entries: [{ ...series, repeat: { ...series.repeat!, until: addDays(day, -1) } }] };
  const later = occs.filter((o) => o.entryId === series.id && o.day >= day);
  if (later.length > 0) change.deleteOccurrences = later.map((o) => ({ entryId: o.entryId, day: o.day }));
  return change;
}

/** The snapshot without the project, its entries, and their occurrences. */
export function removeProject(s: Snapshot, id: string): Snapshot {
  const dead = new Set(s.entries.filter((e) => e.projectId === id).map((e) => e.id));
  return {
    areas: s.areas,
    projects: s.projects.filter((p) => p.id !== id),
    entries: s.entries.filter((e) => !dead.has(e.id)),
    occurrences: s.occurrences.filter((o) => !dead.has(o.entryId)),
  };
}

function occKey(entryId: string, day: Day): string {
  return `${entryId}|${day}`;
}

export function applyChange(s: Snapshot, c: Change): Snapshot {
  const deadEntries = new Set(c.deleteEntryIds ?? []);
  const deadOccs = new Set((c.deleteOccurrences ?? []).map((o) => occKey(o.entryId, o.day)));

  const entries = s.entries.filter((e) => !deadEntries.has(e.id));
  const occurrences = s.occurrences.filter(
    (o) => !deadEntries.has(o.entryId) && !deadOccs.has(occKey(o.entryId, o.day)),
  );

  for (const e of c.entries ?? []) {
    const i = entries.findIndex((x) => x.id === e.id);
    if (i >= 0) entries[i] = e;
    else entries.push(e);
  }

  for (const o of c.occurrences ?? []) {
    const i = occurrences.findIndex((x) => x.entryId === o.entryId && x.day === o.day);
    if (i >= 0) occurrences[i] = o;
    else occurrences.push(o);
  }

  return { areas: s.areas, projects: s.projects, entries, occurrences };
}
