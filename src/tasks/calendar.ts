import type { Day, Entry, Snapshot } from './types';
import { addDays, weekday } from './dates';

// The one-way calendar feed (iCalendar, RFC 5545) that Apple Calendar
// subscribes to. Shared by the app and the server function that serves it,
// so it uses no browser or server APIs.

/** Dates, hard deadlines, and to-dos with a time go in by default; the entry's own checkbox wins. */
export function inCalendar(e: Pick<Entry, 'kind' | 'hard' | 'time'> & { calendar?: boolean | null }): boolean {
  if (e.calendar === true || e.calendar === false) return e.calendar;
  if (e.kind === 'waiting') return false;
  return e.kind === 'date' || e.hard || e.time !== null;
}

/** The day an entry sits on in the calendar: a to-do's planned end if it has one, else its start. */
export function anchorDay(e: Entry): Day {
  return e.kind === 'date' || e.repeat ? e.start : e.end ?? e.start;
}

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Splits a line into pieces of at most 75 bytes, continuation lines starting with a space. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + n > limit) {
      parts.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

const compact = (d: Day) => d.replace(/-/g, '');

function utcStamp(t: Date): string {
  return t.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Minutes the zone is ahead of UTC at a given instant (Chicago: -360 or -300). */
function zoneOffset(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const v = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second'));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** The UTC instant of a local day and time in the zone. */
function localToUtc(day: Day, hhmmss: string, timeZone: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm, ss] = hhmmss.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm, ss);
  const first = guess - zoneOffset(timeZone, new Date(guess)) * 60000;
  return new Date(guess - zoneOffset(timeZone, new Date(first)) * 60000);
}

// US rules since 2007; the zone named in each timed event.
function vtimezone(timeZone: string): string[] {
  if (timeZone !== 'America/Chicago') return [];
  return [
    'BEGIN:VTIMEZONE',
    'TZID:America/Chicago',
    'BEGIN:DAYLIGHT',
    'TZOFFSETFROM:-0600',
    'TZOFFSETTO:-0500',
    'TZNAME:CDT',
    'DTSTART:20070311T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:-0500',
    'TZOFFSETTO:-0600',
    'TZNAME:CST',
    'DTSTART:20071104T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];
}

export interface FeedOptions {
  timeZone: string;
  now: Date;
  /** Entries whose calendar day (or repeat end) is before this day are left out, to keep the feed small. */
  since: Day;
}

/** One event per entry in the calendar; a repeating entry is one weekly series without its skipped days. */
export function toIcs(s: Snapshot, opts: FeedOptions): string {
  const { timeZone, now, since } = opts;
  const projectName = new Map(s.projects.map((p) => [p.id, p.name]));
  const stamp = utcStamp(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//jeongjinkim.com//Tasks//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Tasks',
    `X-WR-TIMEZONE:${timeZone}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...vtimezone(timeZone),
  ];

  const entries = [...s.entries].sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const e of entries) {
    if (!projectName.has(e.projectId) || !inCalendar(e)) continue;
    let day = anchorDay(e);
    if (e.repeat) {
      if (e.repeat.until < since || e.repeat.weekdays.length === 0) continue;
      // The series starts on its first matching weekday.
      while (!e.repeat.weekdays.includes(weekday(day)) && day <= e.repeat.until) day = addDays(day, 1);
      if (day > e.repeat.until) continue;
    } else if (day < since) {
      continue;
    }

    const timed = e.time !== null;
    const summary = e.hard && e.kind === 'todo' ? `Due: ${e.text}` : e.text;
    const description = [projectName.get(e.projectId)!, e.note].filter(Boolean).join('\n\n');
    lines.push('BEGIN:VEVENT', `UID:${e.id}@jeongjinkim.com`, `DTSTAMP:${stamp}`);
    if (timed) {
      lines.push(`DTSTART;TZID=${timeZone}:${compact(day)}T${e.time!.replace(':', '')}00`, 'DURATION:PT30M');
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compact(day)}`, `DTEND;VALUE=DATE:${compact(addDays(day, 1))}`, 'TRANSP:TRANSPARENT');
    }
    if (e.repeat) {
      const until = timed
        ? utcStamp(localToUtc(e.repeat.until, '23:59:59', timeZone))
        : compact(e.repeat.until);
      const byday = [...e.repeat.weekdays].sort((a, b) => a - b).map((d) => BYDAY[d]).join(',');
      lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${byday};UNTIL=${until}`);
      const skipped = s.occurrences
        .filter((o) => o.entryId === e.id && o.status === 'replaced')
        .map((o) => o.day)
        .sort();
      for (const d of skipped) {
        lines.push(timed ? `EXDATE;TZID=${timeZone}:${compact(d)}T${e.time!.replace(':', '')}00` : `EXDATE;VALUE=DATE:${compact(d)}`);
      }
    }
    lines.push(`SUMMARY:${escapeText(summary)}`, `DESCRIPTION:${escapeText(description)}`, 'END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
