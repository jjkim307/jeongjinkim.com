import { afterEach, describe, expect, it } from 'vitest';
import { localSnapshotCache } from './offline';
import { sampleSnapshot } from './fixtures';

afterEach(() => localStorage.clear());

describe('localSnapshotCache', () => {
  it('reads back what it wrote, and nothing after clear', () => {
    const c = localSnapshotCache();
    expect(c.read()).toBeNull();
    c.write(sampleSnapshot());
    expect(c.read()).toEqual(sampleSnapshot());
    c.clear();
    expect(c.read()).toBeNull();
  });

  it('treats damaged or foreign data as empty', () => {
    localStorage.setItem('tasks.lastSnapshot', '{not json');
    expect(localSnapshotCache().read()).toBeNull();
    localStorage.setItem('tasks.lastSnapshot', '{"areas":[]}');
    expect(localSnapshotCache().read()).toBeNull();
  });

  it('does nothing when storage refuses access', () => {
    const c = localSnapshotCache(() => {
      throw new Error('denied');
    });
    expect(() => c.write(sampleSnapshot())).not.toThrow();
    expect(c.read()).toBeNull();
    expect(() => c.clear()).not.toThrow();
  });
});
