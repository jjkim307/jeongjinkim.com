import type { Day, Entry, Occurrence, Repeat } from './types';
import { addDays, weekday } from './dates';

// Day strings are YYYY-MM-DD, so plain string comparison orders them.

export function occurrenceDays(entry: Entry, from: Day, to: Day): Day[] {
  const repeat = entry.repeat;
  if (!repeat) return [];
  const first = from > entry.start ? from : entry.start;
  const last = to < repeat.until ? to : repeat.until;
  const out: Day[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    if (repeat.weekdays.includes(weekday(d))) out.push(d);
  }
  return out;
}

export function outstanding(entry: Entry, occs: Occurrence[], today: Day): Day[] {
  if (!entry.repeat) return [];
  // A row of any status (done, missed, replaced) settles its day.
  const settled = new Set(occs.filter((o) => o.entryId === entry.id).map((o) => o.day));
  return occurrenceDays(entry, entry.start, today).filter((d) => !settled.has(d));
}

export function validateRepeat(start: Day, repeat: Repeat): string | null {
  if (repeat.weekdays.length === 0) return 'Pick at least one weekday.';
  if (repeat.until < start) return 'The repeat end date is before the start date.';
  return null;
}
