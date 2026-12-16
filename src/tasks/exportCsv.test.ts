// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { Snapshot } from './types';
import { exportFileName, toCsv } from './exportCsv';

const base = { note: null, end: null, time: null, hard: false, closedOn: null, repeat: null };

const snap: Snapshot = {
  areas: [
    { id: 'a2', name: 'Teaching', position: 1 },
    { id: 'a1', name: 'Research', position: 0 },
    { id: 'a3', name: 'Service', position: 2 },
  ],
  projects: [
    { id: 'p1', areaId: 'a1', name: 'Paper A', position: 0, archived: false },
    { id: 'p2', areaId: 'a1', name: 'Paper B', position: 1, archived: true },
    { id: 'p3', areaId: 'a2', name: 'Course X', position: 0, archived: false },
  ],
  entries: [
    { ...base, id: 'e2', projectId: 'p1', kind: 'waiting', text: 'Coauthor on draft', start: '2026-12-03', end: '2026-12-10' },
    { ...base, id: 'e1', projectId: 'p1', kind: 'todo', text: 'Write "intro", then methods', start: '2026-12-01', hard: true, closedOn: '2026-12-02' },
    {
      ...base,
      id: 'e3',
      projectId: 'p3',
      kind: 'todo',
      text: 'Office hours',
      start: '2026-12-01',
      time: '10:00',
      repeat: { weekdays: [2, 4], until: '2026-12-31' },
    },
  ],
  occurrences: [
    { entryId: 'e3', day: '2026-12-08', status: 'missed' },
    { entryId: 'e3', day: '2026-12-03', status: 'done' },
    { entryId: 'e3', day: '2026-12-01', status: 'done' },
    { entryId: 'e3', day: '2026-12-10', status: 'replaced' },
  ],
};

describe('toCsv', () => {
  const lines = toCsv(snap).trimEnd().split('\r\n');

  it('starts with the header', () => {
    expect(lines[0]).toBe(
      'Category,Project,Archived,Kind,Text,Note,Start,End,Time,Hard,Closed on,Repeats on,Repeat until,Done days,Missed days,Skipped days,Calendar',
    );
  });

  it('orders by category, project, then start day, and quotes commas and quotes', () => {
    expect(lines[1]).toBe('Research,Paper A,,To-do,"Write ""intro"", then methods",,2026-12-01,,,Yes,2026-12-02,,,,,,');
    expect(lines[2]).toBe('Research,Paper A,,Waiting,Coauthor on draft,,2026-12-03,2026-12-10,,,,,,,,,');
  });

  it('keeps a project with no entries and a category with no projects', () => {
    expect(lines[3]).toBe('Research,Paper B,Yes');
    expect(lines[5]).toBe('Service');
  });

  it('writes repeat days and per-day statuses', () => {
    expect(lines[4]).toBe(
      'Teaching,Course X,,To-do,Office hours,,2026-12-01,,10:00,,,Tue Thu,2026-12-31,2026-12-01; 2026-12-03,2026-12-08,2026-12-10,',
    );
  });

  it('has one line per row', () => {
    expect(lines).toHaveLength(6);
  });
});

describe('exportFileName', () => {
  it('names the file by day', () => {
    expect(exportFileName('2026-12-14')).toBe('Tasks 2026-12-14.csv');
  });
});
