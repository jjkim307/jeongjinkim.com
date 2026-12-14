import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEXT_SCALES, readAddMode, readTextScale, writeAddMode, writeTextScale } from './prefs';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('text size preference', () => {
  it('has six steps and defaults to 1.075', () => {
    expect(TEXT_SCALES).toEqual([0.9, 1, 1.075, 1.15, 1.3, 1.45]);
    expect(readTextScale()).toBe(1.075);
  });

  it('writes under tasks.textScale and reads it back', () => {
    writeTextScale(1);
    expect(localStorage.getItem('tasks.textScale')).toBe('1');
    expect(readTextScale()).toBe(1);
  });

  it('treats an invalid stored value as the default', () => {
    for (const bad of ['', 'big', '2', '0', 'NaN']) {
      localStorage.setItem('tasks.textScale', bad);
      expect(readTextScale()).toBe(1.075);
    }
  });

  it('does not throw when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(readTextScale()).toBe(1.075);
    expect(() => writeTextScale(1.3)).not.toThrow();
  });

  it('does not throw when localStorage itself cannot be reached', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(readTextScale()).toBe(1.075);
    expect(() => writeTextScale(0.9)).not.toThrow();
    expect(readAddMode()).toBe('panel');
    expect(() => writeAddMode('button')).not.toThrow();
  });
});

describe('add mode preference', () => {
  it('defaults to panel', () => {
    expect(readAddMode()).toBe('panel');
  });

  it('writes under tasks.addMode and reads it back', () => {
    writeAddMode('button');
    expect(localStorage.getItem('tasks.addMode')).toBe('button');
    expect(readAddMode()).toBe('button');
    writeAddMode('panel');
    expect(readAddMode()).toBe('panel');
  });

  it('treats an unknown stored value as panel', () => {
    localStorage.setItem('tasks.addMode', 'sideways');
    expect(readAddMode()).toBe('panel');
  });
});
