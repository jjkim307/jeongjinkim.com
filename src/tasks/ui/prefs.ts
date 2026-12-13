// Per-device display preferences, kept in localStorage. Storage may be
// missing or refuse access (private browsing); then reads give the default
// and writes do nothing.

const SCALE_KEY = 'tasks.textScale';

/** Text size steps, smallest to largest; 1 is the default. */
export const TEXT_SCALES: readonly number[] = [0.9, 1, 1.15, 1.3];

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the choice lasts until the page is reloaded.
  }
}

export function readTextScale(): number {
  const raw = read(SCALE_KEY);
  const n = raw === null || raw === '' ? NaN : Number(raw);
  return TEXT_SCALES.includes(n) ? n : 1;
}

export function writeTextScale(scale: number): void {
  write(SCALE_KEY, String(scale));
}
