import type { Snapshot } from './types';

// The last data loaded from the server, kept in this browser so the app can
// still show it without a connection. Cleared on sign-out.

export interface SnapshotCache {
  read(): Snapshot | null;
  write(s: Snapshot): void;
  clear(): void;
}

const KEY = 'tasks.lastSnapshot';

function looksLikeSnapshot(v: unknown): v is Snapshot {
  const s = v as Snapshot;
  return !!s && Array.isArray(s.areas) && Array.isArray(s.projects) && Array.isArray(s.entries) && Array.isArray(s.occurrences);
}

/** A cache in localStorage. Storage that is missing or full is treated as empty. */
export function localSnapshotCache(storage: () => Storage = () => window.localStorage): SnapshotCache {
  return {
    read() {
      try {
        const raw = storage().getItem(KEY);
        const v: unknown = raw ? JSON.parse(raw) : null;
        return looksLikeSnapshot(v) ? v : null;
      } catch {
        return null;
      }
    },
    write(s) {
      try {
        storage().setItem(KEY, JSON.stringify(s));
      } catch {
        // No room or no storage: offline viewing shows the previous copy, if any.
      }
    },
    clear() {
      try {
        storage().removeItem(KEY);
      } catch {
        // Nothing to clear.
      }
    },
  };
}

/** Registers the service worker that keeps the app files for offline use. Production builds only. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const start = () => {
    navigator.serviceWorker
      .register('/tasks/sw.js', { scope: '/tasks/' })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        // Hand over the files this first visit already loaded, so the next visit works offline.
        const urls = performance
          .getEntriesByType('resource')
          .map((e) => e.name)
          .filter((u) => u.startsWith(location.origin + '/_astro/') || u.startsWith('https://fonts.'));
        reg.active?.postMessage({ type: 'cache', urls: [location.origin + '/tasks/', ...urls] });
      })
      .catch(() => {
        // No offline copy this time; the app still works online.
      });
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
}
