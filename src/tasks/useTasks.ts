import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { Area, Day, Project, Snapshot } from './types';
import { applyChange, newId, removeProject, type Change } from './actions';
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
  // Optimistic: apply locally, save; on failure set error and reload from the store. Resolves true once saved.
  change(c: Change): Promise<boolean>;
  saveProjects(p: Project[]): Promise<boolean>; // same pattern
  saveAreas(a: Area[]): Promise<boolean>;
  deleteArea(id: string): Promise<boolean>; // removes the area and renumbers the others; same pattern
  deleteProject(id: string): Promise<boolean>; // removes the project with its entries and renumbers the rest of its category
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

  // "Today" follows the clock: re-check when the tab is shown, on focus, and every minute.
  useEffect(() => {
    const refresh = () => setToday(todayIn(timeZone, nowRef.current()));
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refresh);
    const timer = setInterval(refresh, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refresh);
      clearInterval(timer);
    };
  }, [timeZone]);

  // Writes run one at a time, in order. pending holds the local edits of
  // writes not yet settled, so a reload can lay them back on top.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef<Array<(s: Snapshot) => Snapshot>>([]);

  // Apply locally, then save. On failure set the error and show what the
  // store holds (plus edits still queued); if that reload fails too, fall
  // back to the snapshot from before this change.
  const optimistic = useCallback(
    (next: (s: Snapshot) => Snapshot, save: () => Promise<void>): Promise<boolean> => {
      const before = current.current;
      if (!before) return Promise.resolve(false);
      setSnapshot(next(before));
      pending.current.push(next);
      const settle = () => {
        pending.current = pending.current.filter((f) => f !== next);
      };
      const reapply = (s: Snapshot) => pending.current.reduce((acc, f) => f(acc), s);
      const run = queue.current.then(async () => {
        try {
          await save();
          settle();
          return true;
        } catch {
          settle();
          setError(SAVE_ERROR);
          let base = before;
          try {
            base = await store.load();
          } catch {
            // Reload failed: keep the pre-change snapshot and the error.
          }
          setSnapshot(reapply(base));
          return false;
        }
      });
      queue.current = run.then(() => undefined);
      return run;
    },
    [setSnapshot, store],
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
  const deleteArea = useCallback(
    (id: string) => {
      // The remaining areas, renumbered 0..n-1 in order; only the changed rows are saved.
      const rest = (current.current?.areas ?? []).filter((a) => a.id !== id).sort((a, b) => a.position - b.position);
      const renumbered = rest.flatMap((a, i) => (a.position === i ? [] : [{ ...a, position: i }]));
      return optimistic(
        (s) => ({ ...s, areas: upsert(s.areas.filter((a) => a.id !== id), renumbered) }),
        async () => {
          await store.deleteArea(id);
          await store.saveAreas(renumbered);
        },
      );
    },
    [optimistic, store],
  );
  const deleteProject = useCallback(
    (id: string) => {
      const all = current.current?.projects ?? [];
      const gone = all.find((p) => p.id === id);
      // Projects left in the same category (archived too, as the page orders them), renumbered 0..n-1; only changed rows are saved.
      const rest = all
        .filter((p) => p.id !== id && p.areaId === gone?.areaId)
        .sort((a, b) => a.position - b.position);
      const renumbered = rest.flatMap((p, i) => (p.position === i ? [] : [{ ...p, position: i }]));
      return optimistic(
        (s) => {
          const left = removeProject(s, id);
          return { ...left, projects: upsert(left.projects, renumbered) };
        },
        async () => {
          await store.deleteProject(id);
          await store.saveProjects(renumbered);
        },
      );
    },
    [optimistic, store],
  );
  const dismissError = useCallback(() => setError(null), []);

  return { snapshot, today, error, dismissError, change, saveProjects, saveAreas, deleteArea, deleteProject };
}
