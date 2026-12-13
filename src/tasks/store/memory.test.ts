// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import { storeContract } from './contract';
import { DEFAULT_AREAS, demoSnapshot, memoryStore } from './memory';

storeContract(async () => memoryStore());

const AREA = { id: 'a1', name: 'Research', position: 0 };
const PROJECT = { id: 'p1', areaId: 'a1', name: 'Paper A', position: 0, archived: false };

describe('memoryStore', () => {
  it('after failNext, the next apply rejects and load shows nothing changed', async () => {
    const s = memoryStore();
    await s.saveAreas([AREA]);
    const before = await s.load();
    s.failNext();
    await expect(
      s.apply({
        entries: [
          {
            id: 'e1', projectId: 'p1', kind: 'todo', text: 'Sample', note: null, start: '2026-12-01',
            end: null, time: null, hard: false, closedOn: null, repeat: null,
          },
        ],
      }),
    ).rejects.toThrow('offline');
    expect(await s.load()).toEqual(before);
  });

  it('failNext applies to saveAreas and saveProjects, and only once', async () => {
    const s = memoryStore();
    s.failNext();
    await expect(s.saveAreas([AREA])).rejects.toThrow('offline');
    s.failNext();
    await expect(s.saveProjects([PROJECT])).rejects.toThrow('offline');
    expect(await s.load()).toEqual({ areas: [], projects: [], entries: [], occurrences: [] });
    await s.saveAreas([AREA]);
    expect((await s.load()).areas).toEqual([AREA]);
  });

  it('after failNext, deleteArea rejects and keeps the area', async () => {
    const s = memoryStore();
    await s.saveAreas([AREA]);
    s.failNext();
    await expect(s.deleteArea('a1')).rejects.toThrow('offline');
    expect((await s.load()).areas).toEqual([AREA]);
  });

  it('starts from a copy of the initial snapshot', async () => {
    const initial = demoSnapshot('2026-12-13');
    const s = memoryStore(initial);
    initial.areas[0].name = 'Changed';
    expect((await s.load()).areas[0].name).toBe('Research');
  });
});

describe('demoSnapshot', () => {
  const today = '2026-12-13';
  const snap = demoSnapshot(today);

  it('has the five default areas, an empty Mentoring area, and six projects that point at them', () => {
    expect(DEFAULT_AREAS).toEqual(['Research', 'Teaching', 'Service', 'Journal Review', 'SIOP']);
    expect(snap.areas.map((a) => a.name)).toEqual([...DEFAULT_AREAS, 'Mentoring']);
    expect(snap.areas.map((a) => a.position)).toEqual([0, 1, 2, 3, 4, 5]);
    const mentoring = snap.areas.find((a) => a.name === 'Mentoring')!;
    expect(snap.projects.some((p) => p.areaId === mentoring.id)).toBe(false);
    expect(snap.projects).toHaveLength(6);
    const areaIds = new Set(snap.areas.map((a) => a.id));
    for (const p of snap.projects) expect(areaIds.has(p.areaId)).toBe(true);
  });

  it('has about twelve entries covering every kind, all in known projects', () => {
    expect(snap.entries.length).toBeGreaterThanOrEqual(10);
    expect(snap.entries.length).toBeLessThanOrEqual(14);
    expect(new Set(snap.entries.map((e) => e.kind))).toEqual(new Set(['todo', 'waiting', 'date']));
    const projectIds = new Set(snap.projects.map((p) => p.id));
    for (const e of snap.entries) expect(projectIds.has(e.projectId)).toBe(true);
    expect(new Set(snap.entries.map((e) => e.id)).size).toBe(snap.entries.length);
  });

  it('includes the required cases, dated relative to today', () => {
    const e = snap.entries;
    expect(e.some((x) => x.hard && (x.end ?? x.start) === addDays(today, 3))).toBe(true);
    expect(
      e.some((x) => x.kind === 'todo' && !x.repeat && x.closedOn === null && x.start === addDays(today, -4) && x.end !== null && x.end < today),
    ).toBe(true);
    expect(e.some((x) => x.kind === 'todo' && x.closedOn === today)).toBe(true);
    expect(e.some((x) => x.kind === 'waiting' && x.closedOn === null && x.end === today)).toBe(true);
    expect(e.some((x) => x.kind === 'waiting' && x.closedOn === null && x.end === null)).toBe(true);
    expect(
      e.some((x) => x.kind === 'date' && !x.repeat && x.time !== null && x.start > today && x.start <= addDays(today, 7)),
    ).toBe(true);
  });

  it('includes a weekly series from three weeks ago to six weeks ahead, earlier days done', () => {
    const series = snap.entries.find((x) => x.repeat !== null)!;
    expect(series.start).toBe(addDays(today, -21));
    expect(series.repeat!.until).toBe(addDays(today, 42));
    expect(series.repeat!.weekdays).toHaveLength(1);
    const done = snap.occurrences.filter((o) => o.entryId === series.id);
    expect(done.map((o) => o.day)).toEqual([addDays(today, -21), addDays(today, -14), addDays(today, -7)]);
    expect(done.every((o) => o.status === 'done')).toBe(true);
  });

  it('builds the same shape for another today', () => {
    const other = demoSnapshot('2027-03-02');
    expect(other.entries.some((x) => x.kind === 'todo' && x.closedOn === '2027-03-02')).toBe(true);
  });
});
