import type { Day } from './types';

// All arithmetic runs on UTC midnights so daylight-saving changes never
// produce a 23- or 25-hour day.

const MS_PER_DAY = 86_400_000;
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function parts(day: Day): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number);
  return [y, m, d];
}

function toUtcMs(day: Day): number {
  const [y, m, d] = parts(day);
  return Date.UTC(y, m - 1, d);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function fromUtcMs(ms: number): Day {
  const dt = new Date(ms);
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function todayIn(timeZone: string, now: Date = new Date()): Day {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addDays(day: Day, n: number): Day {
  return fromUtcMs(toUtcMs(day) + n * MS_PER_DAY);
}

export function diffDays(a: Day, b: Day): number {
  return Math.round((toUtcMs(a) - toUtcMs(b)) / MS_PER_DAY);
}

export function weekday(day: Day): number {
  return new Date(toUtcMs(day)).getUTCDay();
}

export function rangeDays(from: Day, count: number): Day[] {
  const out: Day[] = [];
  for (let i = 0; i < count; i++) out.push(addDays(from, i));
  return out;
}

export function isValidDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = parts(s);
  if (m < 1 || m > 12 || d < 1) return false;
  return fromUtcMs(Date.UTC(y, m - 1, d)) === s;
}

export function formatShort(day: Day): string {
  const [, m, d] = parts(day);
  return `${WEEKDAYS_SHORT[weekday(day)]} ${m}/${d}`;
}

export function formatLong(day: Day): string {
  const [, m, d] = parts(day);
  return `${WEEKDAYS_LONG[weekday(day)]}, ${MONTHS_LONG[m - 1]} ${d}`;
}

export function monthGrid(year: number, month1to12: number): (Day | null)[][] {
  const first = fromUtcMs(Date.UTC(year, month1to12 - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
  const cells: (Day | null)[] = Array(weekday(first)).fill(null);
  for (let i = 0; i < daysInMonth; i++) cells.push(addDays(first, i));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (Day | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
