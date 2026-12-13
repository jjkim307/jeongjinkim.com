// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { Entry, Occurrence } from './types';
import { occurrenceDays, outstanding, validateRepeat } from './repeat';

const e: Entry = {
  id: 'e1',
  projectId: 'p1',
  kind: 'todo',
  text: 'Course 101 weekly prep',
  note: null,
  start: '2026-12-01',
  end: null,
  time: null,
  hard: false,
  closedOn: null,
  repeat: { weekdays: [2], until: '2026-12-22' },
};

describe('occurrenceDays', () => {
  it('lists every repeat day when the window covers the whole series', () => {
    expect(occurrenceDays(e, '2026-11-01', '2027-01-31')).toEqual([
      '2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22',
    ]);
  });

  it('lists only repeat days inside a narrow window', () => {
    expect(occurrenceDays(e, '2026-12-09', '2026-12-16')).toEqual(['2026-12-15']);
  });

  it('returns no days for a non-repeating entry', () => {
    expect(occurrenceDays({ ...e, repeat: null }, '2026-11-01', '2027-01-31')).toEqual([]);
  });
});

describe('outstanding', () => {
  const occs: Occurrence[] = [{ entryId: e.id, day: '2026-12-01', status: 'done' as const }];

  it('lists past and current occurrence days without a row', () => {
    expect(outstanding(e, occs, '2026-12-16')).toEqual(['2026-12-08', '2026-12-15']);
  });

  it('lists unsettled days after the series has ended', () => {
    expect(outstanding(e, occs, '2027-02-01')).toEqual(['2026-12-08', '2026-12-15', '2026-12-22']);
  });

  it('returns no days when every day so far is settled', () => {
    expect(outstanding(e, occs, '2026-12-07')).toEqual([]);
  });

  it('treats missed and replaced rows as settling a day', () => {
    const rows: Occurrence[] = [
      { entryId: e.id, day: '2026-12-01', status: 'done' },
      { entryId: e.id, day: '2026-12-08', status: 'missed' },
      { entryId: e.id, day: '2026-12-15', status: 'replaced' },
    ];
    expect(outstanding(e, rows, '2027-02-01')).toEqual(['2026-12-22']);
  });

  it('ignores rows that belong to another entry', () => {
    const rows: Occurrence[] = [{ entryId: 'other', day: '2026-12-08', status: 'done' }];
    expect(outstanding(e, rows, '2026-12-08')).toEqual(['2026-12-01', '2026-12-08']);
  });

  it('returns no days for a non-repeating entry', () => {
    expect(outstanding({ ...e, repeat: null }, [], '2027-02-01')).toEqual([]);
  });
});

describe('validateRepeat', () => {
  it('requires at least one weekday', () => {
    expect(validateRepeat('2026-12-01', { weekdays: [], until: '2026-12-22' })).toBe('Pick at least one weekday.');
  });

  it('rejects an end date before the start date', () => {
    expect(validateRepeat('2026-12-10', { weekdays: [2], until: '2026-12-01' })).toBe(
      'The repeat end date is before the start date.',
    );
  });

  it('accepts a valid repeat', () => {
    expect(validateRepeat('2026-12-01', { weekdays: [2], until: '2026-12-22' })).toBeNull();
  });
});
