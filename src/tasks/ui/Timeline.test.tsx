import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sampleSnapshot } from '../fixtures';
import { timelineRows } from '../timeline';
import type { Entry, Snapshot } from '../types';
import type { Tasks } from '../useTasks';
import { Timeline, dragResult } from './Timeline';

const TODAY = '2026-12-13';

afterEach(() => {
  cleanup();
});

function fakeTasks(snapshot: Snapshot = sampleSnapshot()): Tasks {
  return {
    snapshot,
    today: TODAY,
    error: null,
    dismissError: () => {},
    change: vi.fn(async () => {}),
    saveProjects: async () => {},
    saveAreas: async () => {},
  };
}

function setup(snapshot?: Snapshot) {
  const tasks = fakeTasks(snapshot);
  const onOpen = vi.fn();
  render(<Timeline tasks={tasks} onOpen={onOpen} />);
  return { tasks, onOpen };
}

async function click(el: Element) {
  await act(async () => {
    fireEvent.click(el);
  });
}

const headerCells = () => document.querySelectorAll('.tl .h');
const bars = (id: string) => [...document.querySelectorAll<HTMLElement>(`.tl .b[data-entry="${id}"]`)];

const base: Entry = {
  id: 'e1', projectId: 'p1', kind: 'todo', text: 'Sample', note: null,
  start: '2026-12-10', end: '2026-12-15', time: null, hard: false, closedOn: null, repeat: null,
};

describe('Timeline', () => {
  it('shows 14 day columns by default and 42 after choosing 6 weeks', async () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Next two weeks' })).toBeTruthy();
    expect(headerCells().length).toBe(14);
    expect(headerCells()[0].textContent).toBe('S 13');
    await click(screen.getByRole('button', { name: '6 weeks' }));
    expect(headerCells().length).toBe(42);
    expect(headerCells()[0].textContent).toBe('13');
  });

  it('places a to-do bar at the column and span from timelineRows', () => {
    const snapshot = sampleSnapshot();
    setup(snapshot);
    const expected = timelineRows(snapshot, TODAY, 14, TODAY)
      .flatMap((r) => r.bars)
      .filter((b) => b.entryId === 'reviews' && b.kind === 'todo');
    expect(expected.length).toBe(1);
    const el = bars('reviews').find((b) => b.classList.contains('do'))!;
    expect(el.style.gridColumn).toBe(`${expected[0].col + 2} / span ${expected[0].span}`);
  });

  it('opens the entry when a bar is clicked', async () => {
    const snapshot = sampleSnapshot();
    const { onOpen } = setup(snapshot);
    await click(bars('coauthor')[0]);
    expect(onOpen).toHaveBeenCalledWith(snapshot.entries.find((e) => e.id === 'coauthor'), undefined);
  });

  it('passes the occurrence day when a repeating bar is clicked', async () => {
    const { onOpen } = setup();
    // Weekly on Sunday: occurrences on 12/13 and 12/20 in the window.
    await click(bars('seminar')[1]);
    expect(onOpen.mock.calls[0][0].id).toBe('seminar');
    expect(onOpen.mock.calls[0][1]).toBe('2026-12-20');
  });

  it('Later then Today returns to the default window', async () => {
    setup();
    await click(screen.getByRole('button', { name: 'Later' }));
    expect(screen.queryByRole('heading', { name: 'Next two weeks' })).toBeNull();
    expect(headerCells()[0].textContent).toBe('S 20');
    await click(screen.getByRole('button', { name: 'Today' }));
    expect(screen.getByRole('heading', { name: 'Next two weeks' })).toBeTruthy();
    expect(headerCells()[0].textContent).toBe('S 13');
  });

  it('shows a note instead of a grid when there are no projects', () => {
    const s = sampleSnapshot();
    s.projects = [];
    s.entries = [];
    setup(s);
    expect(screen.getByText('No projects yet. Add one on the Projects tab.')).toBeTruthy();
    expect(document.querySelector('.tl')).toBeNull();
  });
});

describe('dragResult', () => {
  it('moves the end of a to-do by the dragged days', () => {
    expect(dragResult(base, 'end', 2, TODAY)).toEqual({ ...base, end: '2026-12-17' });
  });

  it('ignores an end dragged before the start', () => {
    expect(dragResult(base, 'end', -6, TODAY)).toBeNull();
  });

  it('moves the start, and ignores a start dragged past the end', () => {
    expect(dragResult(base, 'start', -3, TODAY)).toEqual({ ...base, start: '2026-12-07' });
    expect(dragResult(base, 'start', 6, TODAY)).toBeNull();
  });

  it('sets the end of an open-ended waiting item from today', () => {
    const w: Entry = { ...base, kind: 'waiting', end: null };
    expect(dragResult(w, 'end', 3, TODAY)).toEqual({ ...w, end: '2026-12-16' });
  });

  it('returns null for zero moves, dates, closed, and repeating entries', () => {
    expect(dragResult(base, 'end', 0, TODAY)).toBeNull();
    expect(dragResult({ ...base, kind: 'date', end: null }, 'end', 1, TODAY)).toBeNull();
    expect(dragResult({ ...base, closedOn: TODAY }, 'end', 1, TODAY)).toBeNull();
    expect(dragResult({ ...base, repeat: { weekdays: [1], until: '2027-01-31' } }, 'end', 1, TODAY)).toBeNull();
  });
});
