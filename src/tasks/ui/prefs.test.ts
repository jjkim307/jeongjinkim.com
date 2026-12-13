import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEXT_SCALES, readTextScale, writeTextScale } from './prefs';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('text size preference', () => {
  it('has four steps and defaults to 1', () => {
    expect(TEXT_SCALES).toEqual([0.9, 1, 1.15, 1.3]);
    expect(readTextScale()).toBe(1);
  });

  it('writes under tasks.textScale and reads it back', () => {
    writeTextScale(1.15);
    expect(localStorage.getItem('tasks.textScale')).toBe('1.15');
    expect(readTextScale()).toBe(1.15);
  });

  it('treats an invalid stored value as the default', () => {
    for (const bad of ['', 'big', '2', '0', 'NaN']) {
      localStorage.setItem('tasks.textScale', bad);
      expect(readTextScale()).toBe(1);
    }
  });

  it('does not throw when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(readTextScale()).toBe(1);
    expect(() => writeTextScale(1.3)).not.toThrow();
  });

  it('does not throw when localStorage itself cannot be reached', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(readTextScale()).toBe(1);
    expect(() => writeTextScale(0.9)).not.toThrow();
  });
});
