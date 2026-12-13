// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { anchorDay, hardDeadlines, todosToday, datesToday, waitingNow } from './today';
import { sampleSnapshot, seriesSnapshot } from './fixtures';

const T = '2026-12-13';
const s = sampleSnapshot();
const s2 = seriesSnapshot();

function ids(items: { entry: { id: string } }[]): string[] {
  return items.map((i) => i.entry.id);
}

function find<I extends { entry: { id: string } }>(items: I[], id: string): I {
  const hit = items.find((i) => i.entry.id === id);
  if (!hit) throw new Error(`no item ${id} in [${ids(items).join(', ')}]`);
  return hit;
}

describe('anchorDay', () => {
  const byId = (id: string) => s.entries.find((e) => e.id === id)!;
  it('uses end for a todo or waiting entry that has one, else start; start for a date', () => {
    expect(anchorDay(byId('overdue'))).toBe('2026-12-10');
    expect(anchorDay(byId('carry'))).toBe('2026-12-09');
    expect(anchorDay(byId('irb'))).toBe('2026-12-12');
    expect(anchorDay(byId('waitLater'))).toBe('2026-12-15');
    expect(anchorDay(byId('grades'))).toBe('2026-12-16');
  });
});

describe('hardDeadlines', () => {
  it('lists open hard todos and dates due within 14 days, overdue included, sorted by due', () => {
    expect(hardDeadlines(s, T).map((h) => [h.entry.id, h.daysLeft])).toEqual([
      ['overdue', -3], ['grades', 3], ['reviews', 5],
    ]);
  });

  it('carries the due day and the project', () => {
    const h = find(hardDeadlines(s, T), 'grades');
    expect(h.due).toBe('2026-12-16');
    expect(h.project.id).toBe('p2');
  });

  it('uses the earliest outstanding occurrence, else the next one, for a repeating entry', () => {
    expect(hardDeadlines(s2, '2026-12-16').map((h) => [h.entry.id, h.due, h.daysLeft])).toEqual([
      ['series2', '2026-12-08', -8],
      ['weeklyHard', '2026-12-18', 2],
    ]);
  });
});

describe('todosToday', () => {
  it('carries over an open todo that started earlier', () => {
    expect(ids(todosToday(s, T))).toContain('carry');
  });

  it('drops a todo ticked yesterday and shows one ticked today as done', () => {
    expect(ids(todosToday(s, T))).not.toContain('doneYesterday');
    expect(find(todosToday(s, T), 'doneToday').done).toBe(true);
    expect(find(todosToday(s, T), 'carry')).toMatchObject({ done: false, missed: 0, occurrenceDay: null });
  });

  it('leaves out a todo that starts later', () => {
    expect(ids(todosToday(s, T))).not.toContain('later');
  });

  it('shows the last unticked day of a series past its end date', () => {
    expect(find(todosToday(s, T), 'series')).toMatchObject({ occurrenceDay: '2026-12-08', missed: 0, done: false });
  });

  it('counts earlier unticked days of a series as missed', () => {
    expect(find(todosToday(s2, '2026-12-16'), 'series2')).toMatchObject({ occurrenceDay: '2026-12-15', missed: 1, done: false });
  });

  it('shows a series ticked today as done, and hides a settled series with no row today', () => {
    expect(find(todosToday(s, T), 'seriesDoneToday')).toMatchObject({ done: true, missed: 0, occurrenceDay: T });
    expect(ids(todosToday(s, T))).not.toContain('seriesSettled');
  });

  it('orders by area position, then project position, then start', () => {
    expect(ids(todosToday(s, T))).toEqual(['series', 'overdue', 'carry', 'seriesDoneToday', 'doneToday']);
  });
});

describe('datesToday', () => {
  it('lists dates on today, one-off or repeating, with done status', () => {
    const items = datesToday(s, T);
    expect(ids(items).sort()).toEqual(['meeting', 'seminar', 'talk']);
    expect(find(items, 'meeting').done).toBe(false);
    expect(find(items, 'talk').done).toBe(true);
    expect(find(items, 'seminar')).toMatchObject({ done: true, occurrenceDay: T });
  });
});

describe('waitingNow', () => {
  it('lists open waiting items that have started, due ones first', () => {
    expect(waitingNow(s, T).map((w) => [w.entry.id, w.due])).toEqual([['irb', true], ['coauthor', false]]);
  });
});

describe('archived projects', () => {
  it('are dropped by every selector', () => {
    for (const f of [hardDeadlines, todosToday, datesToday, waitingNow]) {
      const got = ids(f(s, T));
      expect(got).not.toContain('inArchived');
      expect(got).not.toContain('inArchivedDate');
      expect(got).not.toContain('inArchivedWaiting');
    }
  });
});
