// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { Entry, Occurrence, Snapshot } from './types';
import {
  applyChange,
  closeWaiting,
  deleteThisAndLater,
  deleteThisOccurrence,
  editThisAndLater,
  editThisOccurrence,
  extendWaiting,
  followUp,
  newId,
  removeProject,
  tick,
  untick,
} from './actions';

// 2026-12-01 is a Tuesday.
const todo: Entry = {
  id: 't', projectId: 'p1', kind: 'todo', text: 'Draft Paper A', note: null,
  start: '2026-12-10', end: null, time: null, hard: false, closedOn: null, repeat: null,
};
const hardDate: Entry = { ...todo, id: 'd', kind: 'date', start: '2026-12-13', hard: true };
const series: Entry = {
  ...todo, id: 's', text: 'Course 101 prep', start: '2026-12-01',
  repeat: { weekdays: [2], until: '2027-01-31' },
};
// 12/01 done; 12/08 and 12/15 outstanding on 12/16.
const occs: Occurrence[] = [{ entryId: 's', day: '2026-12-01', status: 'done' }];
const waiting: Entry = {
  ...todo, id: 'w', kind: 'waiting', projectId: 'p2', text: 'Reviews back', start: '2026-12-01', end: '2026-12-20',
};

describe('newId', () => {
  it('returns distinct non-empty ids', () => {
    const a = newId();
    expect(a.length).toBeGreaterThan(0);
    expect(newId()).not.toBe(a);
  });
});

describe('tick', () => {
  it('closes a non-repeating to-do today', () => {
    expect(tick(todo, [], '2026-12-13').entries![0].closedOn).toBe('2026-12-13');
  });

  it('closes a hard date the same way', () => {
    const c = tick(hardDate, [], '2026-12-13');
    expect(c.entries).toEqual([{ ...hardDate, closedOn: '2026-12-13' }]);
    expect(c.occurrences).toBeUndefined();
  });

  it('marks the latest outstanding day done and earlier ones missed', () => {
    expect(tick(series, occs, '2026-12-16').occurrences).toEqual([
      { entryId: 's', day: '2026-12-08', status: 'missed' },
      { entryId: 's', day: '2026-12-15', status: 'done' }]);
  });

  it('never closes a series', () => {
    expect(tick(series, occs, '2026-12-16').entries).toBeUndefined();
  });

  it('marks an outstanding day equal to today done', () => {
    const settled: Occurrence[] = [...occs, { entryId: 's', day: '2026-12-08', status: 'done' }];
    expect(tick(series, settled, '2026-12-15').occurrences).toEqual([
      { entryId: 's', day: '2026-12-15', status: 'done' }]);
  });

  it('returns an empty change when nothing is outstanding', () => {
    expect(tick(series, occs, '2026-12-07')).toEqual({});
  });

  it('does not mutate its inputs', () => {
    const before = JSON.stringify([todo, occs]);
    tick(todo, occs, '2026-12-13');
    tick(series, occs, '2026-12-16');
    expect(JSON.stringify([todo, occs])).toBe(before);
  });
});

describe('untick', () => {
  it('reopens a non-repeating entry', () => {
    const closed = { ...todo, closedOn: '2026-12-13' };
    expect(untick(closed, [], '2026-12-13').entries).toEqual([{ ...todo, closedOn: null }]);
  });

  it('removes the done row and the contiguous missed rows the last tick wrote', () => {
    const after = [...occs, ...tick(series, occs, '2026-12-16').occurrences!];
    expect(untick(series, after, '2026-12-16')).toEqual({
      deleteOccurrences: [
        { entryId: 's', day: '2026-12-15' },
        { entryId: 's', day: '2026-12-08' },
      ],
    });
  });

  it('stops at the first earlier day that is not missed', () => {
    const rows: Occurrence[] = [
      { entryId: 's', day: '2026-12-01', status: 'missed' },
      { entryId: 's', day: '2026-12-08', status: 'done' },
      { entryId: 's', day: '2026-12-15', status: 'missed' },
      { entryId: 's', day: '2026-12-22', status: 'done' },
    ];
    expect(untick(series, rows, '2026-12-23').deleteOccurrences).toEqual([
      { entryId: 's', day: '2026-12-22' },
      { entryId: 's', day: '2026-12-15' },
    ]);
  });

  it('skips replaced days when finding the last tick', () => {
    const rows: Occurrence[] = [
      { entryId: 's', day: '2026-12-01', status: 'missed' },
      { entryId: 's', day: '2026-12-08', status: 'replaced' },
      { entryId: 's', day: '2026-12-15', status: 'done' },
      { entryId: 's', day: '2026-12-22', status: 'replaced' },
    ];
    expect(untick(series, rows, '2026-12-23').deleteOccurrences).toEqual([
      { entryId: 's', day: '2026-12-15' },
      { entryId: 's', day: '2026-12-01' },
    ]);
  });

  it('returns an empty change when the latest day is not done', () => {
    expect(untick(series, occs, '2026-12-16')).toEqual({});
  });

  it('round-trips with tick through applyChange', () => {
    const s0: Snapshot = { areas: [], projects: [], entries: [series], occurrences: occs };
    const s1 = applyChange(s0, tick(series, s0.occurrences, '2026-12-16'));
    const s2 = applyChange(s1, untick(series, s1.occurrences, '2026-12-16'));
    expect(s2.occurrences).toEqual(occs);
  });
});

describe('followUp', () => {
  it('closes the waiting item and adds a to-do in the same project', () => {
    const fu = followUp(waiting, '2026-12-13', 'Email the editor');
    expect(fu.entries!.find(e => e.id === waiting.id)!.closedOn).toBe('2026-12-13');
    expect(fu.entries!.find(e => e.id !== waiting.id)).toMatchObject({ kind: 'todo', projectId: waiting.projectId, start: '2026-12-13', text: 'Email the editor', closedOn: null });
  });

  it('gives the new to-do empty optional fields', () => {
    const fu = followUp(waiting, '2026-12-13', 'Email the editor');
    expect(fu.entries!.find(e => e.id !== waiting.id)).toMatchObject({
      note: null, end: null, time: null, hard: false, repeat: null,
    });
  });
});

describe('extendWaiting', () => {
  it('moves the expected end', () => {
    expect(extendWaiting(waiting, '2027-01-15').entries![0].end).toBe('2027-01-15');
  });
});

describe('closeWaiting', () => {
  it('closes the waiting item today', () => {
    expect(closeWaiting(waiting, '2026-12-13').entries).toEqual([{ ...waiting, closedOn: '2026-12-13' }]);
  });
});

describe('editThisAndLater', () => {
  it('ends the old series the day before and starts a new one', () => {
    const later = editThisAndLater(series, '2026-12-15', { ...series, text: 'New text' }, occs);
    expect(later.entries!.find(e => e.id === series.id)!.repeat!.until).toBe('2026-12-14');
    expect(later.entries!.find(e => e.id !== series.id)).toMatchObject({ start: '2026-12-15', text: 'New text' });
  });

  it('keeps the old series text and the edited repeat rule', () => {
    const rule = { weekdays: [4], until: '2027-03-01' };
    const later = editThisAndLater(series, '2026-12-15', { ...series, text: 'New text', repeat: rule }, occs);
    expect(later.entries!.find(e => e.id === series.id)!.text).toBe('Course 101 prep');
    expect(later.entries!.find(e => e.id !== series.id)!.repeat).toEqual(rule);
  });

  it('edits in place when the day is the series start', () => {
    const edited = { ...series, text: 'New text' };
    expect(editThisAndLater(series, '2026-12-01', edited, occs)).toEqual({ entries: [edited] });
  });

  it('moves the old series rows on or after the split day to the new series', () => {
    const rows: Occurrence[] = [
      { entryId: 's', day: '2026-12-08', status: 'missed' },
      { entryId: 's', day: '2026-12-15', status: 'done' },
      { entryId: 's', day: '2026-12-22', status: 'replaced' },
      { entryId: 'other', day: '2026-12-22', status: 'done' },
      ...occs,
    ];
    const later = editThisAndLater(series, '2026-12-15', { ...series, text: 'New text' }, rows);
    const newId = later.entries!.find((e) => e.id !== series.id)!.id;
    expect(later.deleteOccurrences).toEqual([
      { entryId: 's', day: '2026-12-15' },
      { entryId: 's', day: '2026-12-22' },
    ]);
    expect(later.occurrences).toEqual([
      { entryId: newId, day: '2026-12-15', status: 'done' },
      { entryId: newId, day: '2026-12-22', status: 'replaced' },
    ]);
    const s1 = applyChange({ areas: [], projects: [], entries: [series], occurrences: rows }, later);
    expect(s1.occurrences.filter((o) => o.entryId === 's').map((o) => o.day).sort()).toEqual(['2026-12-01', '2026-12-08']);
  });

  it('opens the new series even if the edited entry carried a finish date', () => {
    const later = editThisAndLater(series, '2026-12-15', { ...series, closedOn: '2026-12-10' }, occs);
    expect(later.entries!.find((e) => e.id !== series.id)!.closedOn).toBeNull();
  });
});

describe('editThisOccurrence', () => {
  it('marks the day replaced and adds a standalone entry', () => {
    const one = editThisOccurrence(series, '2026-12-15', { ...series, text: 'Moved', start: '2026-12-17' }, occs);
    expect(one.occurrences).toEqual([{ entryId: series.id, day: '2026-12-15', status: 'replaced' }]);
    expect(one.entries![0]).toMatchObject({ repeat: null, start: '2026-12-17', text: 'Moved' });
    expect(one.entries![0].id).not.toBe(series.id);
    expect(one.entries![0].closedOn).toBeNull();
  });

  it('closes the standalone entry on that day when the day was already done', () => {
    const rows: Occurrence[] = [...occs, { entryId: 's', day: '2026-12-15', status: 'done' }];
    const one = editThisOccurrence(series, '2026-12-15', { ...series, text: 'Moved' }, rows);
    expect(one.entries![0].closedOn).toBe('2026-12-15');
    const missed: Occurrence[] = [{ entryId: 's', day: '2026-12-15', status: 'missed' }];
    expect(editThisOccurrence(series, '2026-12-15', series, missed).entries![0].closedOn).toBeNull();
  });
});

describe('applyChange', () => {
  const base = (): Snapshot => ({
    areas: [{ id: 'a1', name: 'Research', position: 0 }],
    projects: [{ id: 'p1', areaId: 'a1', name: 'Paper A', position: 0, archived: false }],
    entries: [todo, series],
    occurrences: [...occs, { entryId: 's', day: '2026-12-08', status: 'missed' }],
  });

  it('upserts entries by id and occurrences by entry and day', () => {
    const s = applyChange(base(), {
      entries: [{ ...todo, closedOn: '2026-12-13' }, waiting],
      occurrences: [
        { entryId: 's', day: '2026-12-08', status: 'done' },
        { entryId: 's', day: '2026-12-15', status: 'done' },
      ],
    });
    expect(s.entries).toEqual([{ ...todo, closedOn: '2026-12-13' }, series, waiting]);
    expect(s.occurrences).toEqual([
      ...occs,
      { entryId: 's', day: '2026-12-08', status: 'done' },
      { entryId: 's', day: '2026-12-15', status: 'done' },
    ]);
  });

  it('deletes entries with their occurrences, and single occurrences', () => {
    const s = applyChange(base(), { deleteEntryIds: ['s'] });
    expect(s.entries).toEqual([todo]);
    expect(s.occurrences).toEqual([]);
    const t = applyChange(base(), { deleteOccurrences: [{ entryId: 's', day: '2026-12-08' }] });
    expect(t.occurrences).toEqual(occs);
  });

  it('keeps areas and projects and leaves the input untouched', () => {
    const b = base();
    const before = JSON.stringify(b);
    const s = applyChange(b, { deleteEntryIds: ['t'] });
    expect(s.areas).toEqual(b.areas);
    expect(s.projects).toEqual(b.projects);
    expect(JSON.stringify(b)).toBe(before);
  });
});

describe('deleting part of a repeating entry', () => {
  it('this one hides only that day', () => {
    expect(deleteThisOccurrence(series, '2026-12-15')).toEqual({
      occurrences: [{ entryId: 's', day: '2026-12-15', status: 'replaced' }],
    });
  });

  it('this and later ends the series the day before and drops later rows', () => {
    const rows: Occurrence[] = [...occs, { entryId: 's', day: '2026-12-15', status: 'done' }, { entryId: 'x', day: '2026-12-22', status: 'done' }];
    expect(deleteThisAndLater(series, '2026-12-15', rows)).toEqual({
      entries: [{ ...series, repeat: { weekdays: [2], until: '2026-12-14' } }],
      deleteOccurrences: [{ entryId: 's', day: '2026-12-15' }],
    });
  });

  it('this and later from the first day deletes the whole series', () => {
    expect(deleteThisAndLater(series, '2026-12-01', occs)).toEqual({ deleteEntryIds: ['s'] });
  });
});

describe('removeProject', () => {
  it('drops the project, its entries, and their occurrences, and nothing else', () => {
    const s: Snapshot = {
      areas: [{ id: 'a1', name: 'Research', position: 0 }],
      projects: [
        { id: 'p1', areaId: 'a1', name: 'Paper A', position: 0, archived: false },
        { id: 'p2', areaId: 'a1', name: 'Paper B', position: 1, archived: false },
      ],
      entries: [series, waiting],
      occurrences: [...occs, { entryId: 'w', day: '2026-12-02', status: 'done' }],
    };
    const left = removeProject(s, 'p1');
    expect(left.projects.map((p) => p.id)).toEqual(['p2']);
    expect(left.entries.map((e) => e.id)).toEqual(['w']);
    expect(left.occurrences).toEqual([{ entryId: 'w', day: '2026-12-02', status: 'done' }]);
    expect(left.areas).toEqual(s.areas);
  });
});
