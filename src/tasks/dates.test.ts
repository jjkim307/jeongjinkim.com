// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  todayIn,
  addDays,
  diffDays,
  weekday,
  rangeDays,
  isValidDay,
  formatShort,
  formatLong,
  monthGrid,
} from './dates';

describe('todayIn', () => {
  it('returns the Central day when UTC has already rolled over', () => {
    expect(todayIn('America/Chicago', new Date('2026-12-14T01:00:00Z'))).toBe('2026-12-13'); // 7 pm Central
  });
  it('returns the same day at midday', () => {
    expect(todayIn('America/Chicago', new Date('2026-12-13T18:00:00Z'))).toBe('2026-12-13');
  });
});

describe('addDays', () => {
  it('crosses a year boundary', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  });
  it('crosses the DST change without losing a day', () => {
    expect(addDays('2027-03-13', 2)).toBe('2027-03-15');
  });
});

describe('diffDays', () => {
  it('counts whole days across the DST change', () => {
    expect(diffDays('2027-03-15', '2027-03-13')).toBe(2);
  });
  it('is negative when a is before b', () => {
    expect(diffDays('2026-12-10', '2026-12-13')).toBe(-3);
  });
});

describe('weekday', () => {
  it('returns 3 for a Wednesday', () => {
    expect(weekday('2026-12-16')).toBe(3);
  });
});

describe('rangeDays', () => {
  it('lists consecutive days across a year boundary', () => {
    expect(rangeDays('2026-12-30', 4)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });
});

describe('isValidDay', () => {
  it('rejects a day that does not exist', () => {
    expect(isValidDay('2026-02-30')).toBe(false);
  });
  it('accepts a real day', () => {
    expect(isValidDay('2026-12-13')).toBe(true);
  });
});

describe('formatShort', () => {
  it('formats as weekday and month/day', () => {
    expect(formatShort('2026-12-16')).toBe('Wed 12/16');
  });
});

describe('formatLong', () => {
  it('formats as full weekday, month name, and day', () => {
    expect(formatLong('2026-12-13')).toBe('Sunday, December 13');
  });
});

describe('monthGrid', () => {
  const g = monthGrid(2026, 12);
  it('pads the first week with nulls before the 1st', () => {
    expect(g[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  });
  it('ends with the week holding the last day', () => {
    expect(g.at(-1)![4]).toBe('2026-12-31');
  });
  it('has 7 cells in every week and no all-null weeks', () => {
    expect(g).toHaveLength(5);
    for (const week of g) {
      expect(week).toHaveLength(7);
      expect(week.some((d) => d !== null)).toBe(true);
    }
  });
});
