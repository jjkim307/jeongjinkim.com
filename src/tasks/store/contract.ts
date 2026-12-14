import { describe, expect, it } from 'vitest';
import type { Area, Entry, Occurrence, Project } from '../types';
import type { Store } from './store';

// Shared behavior every Store must pass. Not a test file itself: call
// storeContract(make) from a *.test.ts file.

const AREA: Area = { id: 'a1', name: 'Research', position: 0 };
const PROJECT: Project = { id: 'p1', areaId: 'a1', name: 'Paper A', position: 0, archived: false };

function entry(id: string, text = `Sample ${id}`): Entry {
  return {
    id,
    projectId: 'p1',
    kind: 'todo',
    text,
    note: null,
    start: '2026-12-01',
    end: null,
    time: null,
    hard: false,
    closedOn: null,
    repeat: null,
  };
}

function occ(entryId: string, day: string, status: Occurrence['status'] = 'done'): Occurrence {
  return { entryId, day, status };
}

const sortOccs = (xs: Occurrence[]) =>
  [...xs].sort((a, b) => (a.entryId + a.day).localeCompare(b.entryId + b.day));

export function storeContract(make: () => Promise<Store>): void {
  describe('Store contract', () => {
    it('loads an empty store as four empty arrays', async () => {
      const s = await make();
      expect(await s.load()).toEqual({ areas: [], projects: [], entries: [], occurrences: [] });
    });

    it('returns saved areas, projects, entries, and occurrences', async () => {
      const s = await make();
      await s.saveAreas([AREA]);
      await s.saveProjects([PROJECT]);
      await s.apply({ entries: [entry('e1')], occurrences: [occ('e1', '2026-12-02')] });
      expect(await s.load()).toEqual({
        areas: [AREA],
        projects: [PROJECT],
        entries: [entry('e1')],
        occurrences: [occ('e1', '2026-12-02')],
      });
    });

    it('upserts areas, projects, and entries by id', async () => {
      const s = await make();
      await s.saveAreas([AREA, { id: 'a2', name: 'Teaching', position: 1 }]);
      await s.saveAreas([{ ...AREA, name: 'Research Renamed' }]);
      await s.saveProjects([PROJECT]);
      await s.saveProjects([{ ...PROJECT, archived: true }]);
      await s.apply({ entries: [entry('e1')] });
      await s.apply({ entries: [entry('e1', 'Edited')] });
      const snap = await s.load();
      expect(snap.areas).toHaveLength(2);
      expect(snap.areas.find((a) => a.id === 'a1')!.name).toBe('Research Renamed');
      expect(snap.projects).toEqual([{ ...PROJECT, archived: true }]);
      expect(snap.entries).toEqual([entry('e1', 'Edited')]);
    });

    it('deleteEntryIds removes the entry and its occurrences', async () => {
      const s = await make();
      await s.saveAreas([AREA]);
      await s.saveProjects([PROJECT]);
      await s.apply({
        entries: [entry('e1'), entry('e2')],
        occurrences: [occ('e1', '2026-12-02'), occ('e1', '2026-12-09'), occ('e2', '2026-12-02')],
      });
      await s.apply({ deleteEntryIds: ['e1'] });
      const snap = await s.load();
      expect(snap.entries.map((e) => e.id)).toEqual(['e2']);
      expect(snap.occurrences).toEqual([occ('e2', '2026-12-02')]);
    });

    it('occurrence upsert replaces status for the same (entryId, day)', async () => {
      const s = await make();
      await s.saveAreas([AREA]);
      await s.saveProjects([PROJECT]);
      await s.apply({ entries: [entry('e1')], occurrences: [occ('e1', '2026-12-02', 'missed')] });
      await s.apply({ occurrences: [occ('e1', '2026-12-02', 'done'), occ('e1', '2026-12-09', 'missed')] });
      const snap = await s.load();
      expect(sortOccs(snap.occurrences)).toEqual([
        occ('e1', '2026-12-02', 'done'),
        occ('e1', '2026-12-09', 'missed'),
      ]);
    });

    it('deleteOccurrences removes only the named (entryId, day) rows', async () => {
      const s = await make();
      await s.saveAreas([AREA]);
      await s.saveProjects([PROJECT]);
      await s.apply({
        entries: [entry('e1'), entry('e2')],
        occurrences: [occ('e1', '2026-12-02'), occ('e1', '2026-12-09'), occ('e2', '2026-12-02')],
      });
      await s.apply({ deleteOccurrences: [{ entryId: 'e1', day: '2026-12-02' }] });
      const snap = await s.load();
      expect(snap.entries).toHaveLength(2);
      expect(sortOccs(snap.occurrences)).toEqual([occ('e1', '2026-12-09'), occ('e2', '2026-12-02')]);
    });

    it('deleteOccurrences of a missing row is a no-op', async () => {
      const s = await make();
      await s.saveAreas([AREA]);
      await s.saveProjects([PROJECT]);
      await s.apply({ entries: [entry('e1')], occurrences: [occ('e1', '2026-12-02')] });
      await s.apply({ deleteOccurrences: [{ entryId: 'e1', day: '2026-12-30' }] });
      expect((await s.load()).occurrences).toEqual([occ('e1', '2026-12-02')]);
    });

    it('deleteArea removes an area that no project references', async () => {
      const s = await make();
      await s.saveAreas([AREA, { id: 'a2', name: 'Teaching', position: 1 }]);
      await s.saveProjects([PROJECT]);
      await s.deleteArea('a2');
      const snap = await s.load();
      expect(snap.areas).toEqual([AREA]);
      expect(snap.projects).toEqual([PROJECT]);
    });

    it('deleteArea rejects while a project, even an archived one, references the area', async () => {
      const s = await make();
      await s.saveAreas([AREA]);
      await s.saveProjects([{ ...PROJECT, archived: true }]);
      await expect(s.deleteArea('a1')).rejects.toThrow('Category still has projects.');
      expect((await s.load()).areas).toEqual([AREA]);
    });

    it('deleteProject removes the project with its entries and their occurrences only', async () => {
      const s = await make();
      const other: Project = { ...PROJECT, id: 'p2', name: 'Paper B', position: 1 };
      await s.saveAreas([AREA]);
      await s.saveProjects([PROJECT, other]);
      await s.apply({
        entries: [entry('e1'), { ...entry('e2'), projectId: 'p2' }],
        occurrences: [occ('e1', '2026-12-02'), occ('e2', '2026-12-02')],
      });
      await s.deleteProject('p1');
      const snap = await s.load();
      expect(snap.projects).toEqual([other]);
      expect(snap.entries.map((e) => e.id)).toEqual(['e2']);
      expect(snap.occurrences).toEqual([occ('e2', '2026-12-02')]);
      expect(snap.areas).toEqual([AREA]);
    });

    it('load returns copies that callers cannot use to corrupt the store', async () => {
      const s = await make();
      await s.saveAreas([AREA]);
      await s.saveProjects([PROJECT]);
      await s.apply({ entries: [entry('e1')], occurrences: [occ('e1', '2026-12-02')] });
      const first = await s.load();
      first.areas[0].name = 'Changed';
      first.projects.push({ ...PROJECT, id: 'p9' });
      first.entries[0].text = 'Changed';
      first.occurrences[0].status = 'missed';
      const second = await s.load();
      expect(second.areas).toEqual([AREA]);
      expect(second.projects).toEqual([PROJECT]);
      expect(second.entries).toEqual([entry('e1')]);
      expect(second.occurrences).toEqual([occ('e1', '2026-12-02')]);
    });
  });
}
