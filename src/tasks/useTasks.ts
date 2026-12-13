import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { Area, Day, Project, Snapshot } from './types';
import { applyChange, newId, type Change } from './actions';
import { todayIn } from './dates';
import { DEFAULT_AREAS } from './store/memory';
import type { Store } from './store/store';

export const SAVE_ERROR = 'Could not save. Check your connection and try again.';
export const LOAD_ERROR = 'Could not load your tasks. Check your connection and reload.';

export interface Tasks {
  snapshot: Snapshot | null; // null while loading
  today: Day;
  error: string | null; // last save or load error; cleared by dismissError
  dismissError(): void;
  change(c: Change): Promise<void>; // optimistic: apply locally, save; on failure roll back and set error
  saveProjects(p: Project[]): Promise<void>; // same pattern
  saveAreas(a: Area[]): Promise<void>;
}

function upsert<T extends { id: string }>(rows: T[], incoming: T[]): T[] {
  const out = [...rows];
  for (const r of incoming) {
    const i = out.findIndex((x) => x.id === r.id);
    if (i >= 0) out[i] = r;
    else out.push(r);
  }
  return out;
}

export function useTasks(
  store: Store,
  timeZone: string = 'America/Chicago',
  now: () => Date = () => new Date(),
): Tasks {
  const [snapshot, setSnapshotState] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState<Day>(() => todayIn(timeZone, now()));
  // The latest snapshot, readable synchronously by the save functions.
  const current = useRef<Snapshot | null>(null);
  const nowRef = useRef(now);
  nowRef.current = now;

  const setSnapshot = useCallback((s: Snapshot | null) => {
    current.current = s;
    setSnapshotState(s);
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        let s = await store.load();
        if (s.areas.length === 0) {
          const areas: Area[] = DEFAULT_AREAS.map((name, position) => ({ id: newId(), name, position }));
          await store.saveAreas(areas);
          s = { ...s, areas };
        }
        if (live) setSnapshot(s);
      } catch {
        if (live) setError(LOAD_ERROR);
      }
    })();
    return () => {
      live = false;
    };
  }, [store, setSnapshot]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setToday(todayIn(timeZone, nowRef.current()));
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [timeZone]);

  // Apply locally, then save; on failure restore the snapshot from before and set the error.
  const optimistic = useCallback(
    async (next: (s: Snapshot) => Snapshot, save: () => Promise<void>) => {
      const before = current.current;
      if (!before) return;
      setSnapshot(next(before));
      try {
        await save();
      } catch {
        setSnapshot(before);
        setError(SAVE_ERROR);
      }
    },
    [setSnapshot],
  );

  const change = useCallback(
    (c: Change) => optimistic((s) => applyChange(s, c), () => store.apply(c)),
    [optimistic, store],
  );
  const saveProjects = useCallback(
    (p: Project[]) => optimistic((s) => ({ ...s, projects: upsert(s.projects, p) }), () => store.saveProjects(p)),
    [optimistic, store],
  );
  const saveAreas = useCallback(
    (a: Area[]) => optimistic((s) => ({ ...s, areas: upsert(s.areas, a) }), () => store.saveAreas(a)),
    [optimistic, store],
  );
  const dismissError = useCallback(() => setError(null), []);

  return { snapshot, today, error, dismissError, change, saveProjects, saveAreas };
}
