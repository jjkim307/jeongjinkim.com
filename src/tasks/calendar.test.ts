// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Entry, Snapshot } from './types';
import { anchorDay, fold, inCalendar, toIcs } from './calendar';

const base = { note: null, end: null, time: null, hard: false, closedOn: null, repeat: null };
const e = (p: Partial<Entry> & Pick<Entry, 'id' | 'kind' | 'start'>): Entry => ({ ...base, projectId: 'p1', text: `Text ${p.id}`, ...p });

const snap = (entries: Entry[], occurrences: Snapshot['occurrences'] = []): Snapshot => ({
  areas: [{ id: 'a1', name: 'Research', position: 0 }],
  projects: [{ id: 'p1', areaId: 'a1', name: 'Paper A', position: 0, archived: false }],
  entries,
  occurrences,
});
const opts = { timeZone: 'America/Chicago', now: new Date('2026-12-15T18:00:00Z'), since: '2026-06-01' };
const events = (ics: string) => ics.split('BEGIN:VEVENT').slice(1).map((v) => v.split('END:VEVENT')[0]);

describe('inCalendar', () => {
  it('takes dates, hard deadlines, and timed to-dos by default', () => {
    expect(inCalendar(e({ id: '1', kind: 'date', start: '2026-12-20' }))).toBe(true);
    expect(inCalendar(e({ id: '2', kind: 'todo', start: '2026-12-20', hard: true }))).toBe(true);
    expect(inCalendar(e({ id: '3', kind: 'todo', start: '2026-12-20', time: '09:00' }))).toBe(true);
    expect(inCalendar(e({ id: '4', kind: 'todo', start: '2026-12-20', end: '2026-12-24' }))).toBe(false);
    expect(inCalendar(e({ id: '5', kind: 'waiting', start: '2026-12-20' }))).toBe(false);
  });
  it('lets the entry override the default both ways', () => {
    expect(inCalendar(e({ id: '1', kind: 'date', start: '2026-12-20', calendar: false }))).toBe(false);
    expect(inCalendar(e({ id: '5', kind: 'waiting', start: '2026-12-20', calendar: true }))).toBe(true);
  });
});

describe('anchorDay', () => {
  it('uses the planned end of a to-do, else its start', () => {
    expect(anchorDay(e({ id: '1', kind: 'todo', start: '2026-12-10', end: '2026-12-18' }))).toBe('2026-12-18');
    expect(anchorDay(e({ id: '2', kind: 'todo', start: '2026-12-10' }))).toBe('2026-12-10');
    expect(anchorDay(e({ id: '3', kind: 'date', start: '2026-12-10' }))).toBe('2026-12-10');
  });
});

describe('toIcs', () => {
  it('writes an all-day event for a hard to-do on its planned end, marked Due', () => {
    const ics = toIcs(snap([e({ id: 'h', kind: 'todo', start: '2026-12-10', end: '2026-12-18', hard: true, note: 'See draft, v2' })]), opts);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    const [v] = events(ics);
    expect(v).toContain('UID:h@jeongjinkim.com\r\n');
    expect(v).toContain('DTSTART;VALUE=DATE:20261218\r\n');
    expect(v).toContain('DTEND;VALUE=DATE:20261219\r\n');
    expect(v).toContain('SUMMARY:Due: Text h\r\n');
    expect(v).toContain('DESCRIPTION:Paper A\\n\\nSee draft\\, v2\r\n');
  });

  it('writes a timed event in the local zone', () => {
    const [v] = events(toIcs(snap([e({ id: 't', kind: 'date', start: '2026-12-16', time: '14:30' })]), opts));
    expect(v).toContain('DTSTART;TZID=America/Chicago:20261216T143000\r\n');
    expect(v).toContain('DURATION:PT30M\r\n');
  });

  it('leaves out default-off entries, old entries, and entries of missing projects', () => {
    const ics = toIcs(
      snap([
        e({ id: 'plain', kind: 'todo', start: '2026-12-10', end: '2026-12-12' }),
        e({ id: 'old', kind: 'date', start: '2026-01-10' }),
        e({ id: 'orphan', kind: 'date', start: '2026-12-10', projectId: 'gone' }),
        e({ id: 'wait', kind: 'waiting', start: '2026-12-10' }),
      ]),
      opts,
    );
    expect(events(ics)).toHaveLength(0);
  });

  it('writes a repeating entry as a weekly series starting on its first weekday, without skipped days', () => {
    // 2026-12-01 is a Tuesday; the series runs on Wednesdays and Fridays.
    const series = e({ id: 'r', kind: 'date', start: '2026-12-01', repeat: { weekdays: [5, 3], until: '2027-01-29' } });
    const [v] = events(toIcs(snap([series], [
      { entryId: 'r', day: '2026-12-11', status: 'replaced' },
      { entryId: 'r', day: '2026-12-04', status: 'done' },
    ]), opts));
    expect(v).toContain('DTSTART;VALUE=DATE:20261202\r\n');
    expect(v).toContain('RRULE:FREQ=WEEKLY;BYDAY=WE,FR;UNTIL=20270129\r\n');
    expect(v).toContain('EXDATE;VALUE=DATE:20261211\r\n');
    expect(v).not.toContain('20261204');
  });

  it('ends a timed series at the end of its last local day, in UTC', () => {
    const series = e({ id: 'r', kind: 'todo', start: '2026-12-01', time: '20:00', repeat: { weekdays: [2], until: '2027-01-26' } });
    const [v] = events(toIcs(snap([series]), opts));
    // 23:59:59 Central Standard Time is 05:59:59 UTC the next day.
    expect(v).toContain('RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270127T055959Z\r\n');
    const summer = e({ id: 's', kind: 'todo', start: '2026-12-01', time: '20:00', repeat: { weekdays: [2], until: '2027-07-27' } });
    expect(events(toIcs(snap([summer]), opts))[0]).toContain('UNTIL=20270728T045959Z');
  });
});

describe('fold', () => {
  it('keeps every line within 75 bytes, splitting between characters', () => {
    const line = 'SUMMARY:' + 'Full-text coding of articles 48–61 '.repeat(5);
    const out = fold(line);
    for (const part of out.split('\r\n')) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(out.split('\r\n').map((p, i) => (i === 0 ? p : p.slice(1))).join('')).toBe(line);
  });
});
