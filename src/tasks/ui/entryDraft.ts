import { validateRepeat } from '../repeat';
import type { Day, Entry, Kind } from '../types';

// The form's working copy of an entry. Empty text fields are '' here and
// become null in the saved entry.
export interface Draft {
  kind: Kind;
  projectId: string | null;
  text: string;
  note: string;
  start: Day;
  end: Day | null;
  time: string;
  hard: boolean;
  repeats: boolean;
  weekdays: number[];
  until: Day | null;
  calendar: boolean | null; // null: the calendar default for this kind of entry
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function emptyDraft(today: Day, kind: Kind = 'todo'): Draft {
  return {
    kind, projectId: null, text: '', note: '', start: today, end: null,
    time: '', hard: false, repeats: false, weekdays: [], until: null, calendar: null,
  };
}

export function draftFromEntry(e: Entry): Draft {
  return {
    kind: e.kind,
    projectId: e.projectId,
    text: e.text,
    note: e.note ?? '',
    start: e.start,
    end: e.end,
    time: e.time ?? '',
    hard: e.hard,
    repeats: e.repeat !== null,
    weekdays: e.repeat ? [...e.repeat.weekdays] : [],
    until: e.repeat ? e.repeat.until : null,
    calendar: e.calendar ?? null,
  };
}

export function validateDraft(d: Draft): string | null {
  if (!d.projectId) return 'Pick a project.';
  if (!d.text.trim()) return 'Enter some text.';
  if (d.kind !== 'date' && d.end !== null && d.end < d.start) return 'The end date is before the start date.';
  if (d.kind !== 'waiting' && d.repeats) {
    if (d.until === null) return 'Pick an end date for the repeat.';
    const msg = validateRepeat(d.start, { weekdays: d.weekdays, until: d.until });
    if (msg) return msg;
  }
  if (d.kind !== 'waiting' && d.time !== '' && !TIME.test(d.time)) return 'Enter the time as HH:MM.';
  return null;
}

export function draftToEntry(d: Draft, id: string, closedOn: Day | null): Entry {
  const waiting = d.kind === 'waiting';
  const note = d.note.trim();
  return {
    id,
    projectId: d.projectId!,
    kind: d.kind,
    text: d.text.trim(),
    note: note === '' ? null : note,
    start: d.start,
    end: d.kind === 'date' ? null : d.end,
    time: waiting || d.time === '' ? null : d.time,
    hard: waiting ? false : d.hard,
    closedOn,
    repeat: !waiting && d.repeats && d.until !== null
      ? { weekdays: [...d.weekdays].sort((a, b) => a - b), until: d.until }
      : null,
    ...(d.calendar === null ? {} : { calendar: d.calendar }),
  };
}
