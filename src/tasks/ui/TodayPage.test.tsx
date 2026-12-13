import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { sampleSnapshot, seriesSnapshot } from '../fixtures';
import { memoryStore } from '../store/memory';
import type { Snapshot } from '../types';
import { useTasks } from '../useTasks';
import type { AddMode } from './prefs';
import { TodayPage } from './TodayPage';

// 18:00 UTC is midday in America/Chicago on the same day.
const at = (day: string) => () => new Date(`${day}T18:00:00Z`);
const TODAY = '2026-12-13';

afterEach(() => {
  cleanup();
  // Back to jsdom's own matchMedia.
  delete (window as { matchMedia?: unknown }).matchMedia;
});

async function setup(snapshot: Snapshot = sampleSnapshot(), today: string = TODAY, addMode?: AddMode) {
  const store = memoryStore(snapshot);
  function Harness() {
    const tasks = useTasks(store, 'America/Chicago', at(today));
    return <TodayPage tasks={tasks} addMode={addMode} />;
  }
  const view = render(<Harness />);
  await waitFor(() => expect(screen.getByRole('heading', { name: 'To do today' })).toBeTruthy());
  return { store, ...view };
}

async function click(el: Element) {
  await act(async () => {
    fireEvent.click(el);
  });
}

// A line in the two columns (a hard to-do also appears in the hard-deadline box).
function line(name: string): HTMLElement {
  const columns = document.querySelector('.two') as HTMLElement;
  return within(columns).getByRole('button', { name: `Edit: ${name}` }).closest('li') as HTMLElement;
}

describe('TodayPage', () => {
  it('lists the hard deadlines of the next 14 days in order with day labels', async () => {
    await setup();
    const box = screen.getByRole('region', { name: 'Hard deadlines, next 14 days' });
    const rows = within(box).getAllByRole('listitem');
    expect(rows.map((r) => r.querySelector('.hard-when')!.textContent)).toEqual(['3 days overdue', '3 days', '5 days']);
    expect(rows.map((r) => r.querySelector('.text')!.textContent)).toEqual([
      'Sample overdue', 'Sample grades', 'Sample reviews',
    ]);
    expect([...rows[1].querySelectorAll('.meta > span')].map((e) => e.textContent)).toEqual(['Course 101', 'Wed 12/16']);
  });

  it('labels hard deadlines due today and tomorrow', async () => {
    const s = sampleSnapshot();
    s.entries = s.entries.filter((e) => e.id === 'grades' || e.id === 'reviews');
    s.entries[0] = { ...s.entries[0], start: '2026-12-13' };
    s.entries[1] = { ...s.entries[1], end: '2026-12-14' };
    await setup(s);
    const box = screen.getByRole('region', { name: 'Hard deadlines, next 14 days' });
    expect([...box.querySelectorAll('.hard-when')].map((n) => n.textContent)).toEqual(['Today', 'Tomorrow']);
  });

  it('hides the hard-deadline box when there is nothing due', async () => {
    const s = sampleSnapshot();
    s.entries = s.entries.filter((e) => !e.hard);
    await setup(s);
    expect(screen.queryByRole('region', { name: 'Hard deadlines, next 14 days' })).toBeNull();
  });

  it('ticking a hard deadline closes it and removes it from the box', async () => {
    const { store } = await setup();
    const box = screen.getByRole('region', { name: 'Hard deadlines, next 14 days' });
    await click(within(box).getByRole('checkbox', { name: 'Mark done: Sample grades' }));
    expect((await store.load()).entries.find((e) => e.id === 'grades')!.closedOn).toBe(TODAY);
    expect(within(box).queryByText('Sample grades')).toBeNull();
  });

  it('ticking a to-do saves closedOn today and keeps the line, struck through', async () => {
    const { store } = await setup();
    await click(screen.getByRole('checkbox', { name: 'Mark done: Sample carry' }));
    expect((await store.load()).entries.find((e) => e.id === 'carry')!.closedOn).toBe(TODAY);
    const box = screen.getByRole('checkbox', { name: 'Mark not done: Sample carry' }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(line('Sample carry').classList.contains('done')).toBe(true);
  });

  it('clicking a done checkbox unticks it', async () => {
    const { store } = await setup();
    await click(screen.getByRole('checkbox', { name: 'Mark not done: Sample doneToday' }));
    expect((await store.load()).entries.find((e) => e.id === 'doneToday')!.closedOn).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Mark done: Sample doneToday' })).toBeTruthy();
  });

  it('shows the missed count on a repeating to-do', async () => {
    await setup(seriesSnapshot(), '2026-12-16');
    const row = line('Sample series2');
    expect(row.querySelector('.missed')!.textContent).toBe('1 missed');
  });

  it('lists today\'s dates above the to-dos with their time and no checkbox', async () => {
    await setup();
    const meeting = line('Sample meeting');
    expect(meeting.textContent).toContain('10:00');
    expect(within(meeting).queryByRole('checkbox')).toBeNull();
    const todo = line('Sample carry');
    expect(meeting.compareDocumentPosition(todo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the empty state when there are no to-dos', async () => {
    const s = sampleSnapshot();
    s.entries = s.entries.filter((e) => e.kind !== 'todo');
    await setup(s);
    expect(screen.getByText('Nothing to do today.')).toBeTruthy();
  });

  it('shows Follow up, Extend, and Close only on a due waiting item; Close sets closedOn', async () => {
    const { store } = await setup();
    const irb = line('Sample irb');
    expect([...irb.querySelectorAll('.meta > span')].map((e) => e.textContent)).toEqual(['Paper A', 'until Sat 12/12']);
    const coauthor = line('Sample coauthor');
    expect([...coauthor.querySelectorAll('.meta > span')].map((e) => e.textContent)).toEqual(['Course 101', 'until Sun 12/20']);
    expect(within(coauthor).queryAllByRole('button').map((b) => b.textContent)).toEqual(['Sample coauthor']);
    for (const name of ['Follow up', 'Extend', 'Close']) expect(within(irb).getByRole('button', { name })).toBeTruthy();
    await click(within(irb).getByRole('button', { name: 'Close' }));
    expect((await store.load()).entries.find((e) => e.id === 'irb')!.closedOn).toBe(TODAY);
    // The closed item leaves the waiting column; the timeline still shows it as a done bar.
    expect(within(document.querySelector('.two') as HTMLElement).queryByText('Sample irb')).toBeNull();
  });

  it('Follow up closes the waiting item and creates a to-do with the prefilled text', async () => {
    const { store } = await setup();
    await click(within(line('Sample irb')).getByRole('button', { name: 'Follow up' }));
    const input = screen.getByLabelText('To-do text') as HTMLInputElement;
    expect(input.value).toBe('Follow up: Sample irb');
    await click(screen.getByRole('button', { name: 'Add to-do' }));
    const saved = await store.load();
    expect(saved.entries.find((e) => e.id === 'irb')!.closedOn).toBe(TODAY);
    const todo = saved.entries.find((e) => e.text === 'Follow up: Sample irb')!;
    expect(todo).toMatchObject({ kind: 'todo', projectId: 'p1', start: TODAY });
    expect(screen.getByRole('checkbox', { name: 'Mark done: Follow up: Sample irb' })).toBeTruthy();
  });

  it('Extend picks a new expected end from tomorrow on', async () => {
    const { store } = await setup();
    await click(within(line('Sample irb')).getByRole('button', { name: 'Extend' }));
    // One click on Extend opens the calendar.
    expect(screen.getByRole('dialog', { name: 'Extend to' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Sunday, December 13' }) as HTMLButtonElement).disabled).toBe(true);
    await click(screen.getByRole('button', { name: 'Friday, December 18' }));
    expect((await store.load()).entries.find((e) => e.id === 'irb')!.end).toBe('2026-12-18');
    expect(line('Sample irb').textContent).toContain('until Fri 12/18');
    expect(within(line('Sample irb')).queryByRole('button', { name: 'Close' })).toBeNull();
  });

  it('closing the Extend calendar without choosing cancels Extend', async () => {
    const { store } = await setup();
    await click(within(line('Sample irb')).getByRole('button', { name: 'Extend' }));
    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });
    expect(screen.queryByRole('button', { name: 'Extend to: No date' })).toBeNull();
    expect(within(line('Sample irb')).getByRole('button', { name: 'Extend' })).toBeTruthy();
    expect((await store.load()).entries.find((e) => e.id === 'irb')!.end).toBe('2026-12-12');
  });

  it('focuses the Follow up text field when it opens', async () => {
    await setup();
    await click(within(line('Sample irb')).getByRole('button', { name: 'Follow up' }));
    expect(document.activeElement).toBe(screen.getByLabelText('To-do text'));
  });

  it('shows a muted note when nothing is waiting', async () => {
    const s = sampleSnapshot();
    s.entries = s.entries.filter((e) => e.kind === 'date');
    await setup(s);
    const note = screen.getByText('Nothing waiting on others.');
    expect(note.classList.contains('quiet')).toBe(true);
    expect(screen.getByText('Nothing to do today.').className).toBe(note.className);
  });

  it('the Add button and an entry\'s text open the entry form; Cancel closes it', async () => {
    const { store } = await setup();
    await click(screen.getByRole('button', { name: 'Add' }));
    expect((screen.getByLabelText('Text') as HTMLInputElement).value).toBe('');
    await click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Text')).toBeNull();

    await click(screen.getByRole('button', { name: 'Edit: Sample carry' }));
    const text = screen.getByLabelText('Text') as HTMLInputElement;
    expect(text.value).toBe('Sample carry');
    fireEvent.input(text, { target: { value: 'Carry, revised' } });
    await click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.queryByLabelText('Text')).toBeNull();
    expect((await store.load()).entries.find((e) => e.id === 'carry')!.text).toBe('Carry, revised');
    expect(screen.getByRole('button', { name: 'Edit: Carry, revised' })).toBeTruthy();
  });

  it('shows nothing from an archived project', async () => {
    const snap = sampleSnapshot();
    const archived = snap.entries.filter((e) => e.projectId === 'p3');
    expect(archived.map((e) => e.id)).toEqual(['inArchived', 'inArchivedDate', 'inArchivedWaiting']);
    const { container } = await setup(snap);
    for (const e of archived) expect(container.textContent).not.toContain(e.text);
    expect(container.textContent).not.toContain('Paper Z');
  });

  it('lets the columns shrink; long project names truncate but dates stay whole', () => {
    const css = readFileSync(resolve(__dirname, 'tasks.css'), 'utf8');
    expect(css).toMatch(/\.tasks-app \.two > \* \{\s*min-width: 0;/);
    expect(css).toMatch(/\.tasks-app \.today \.meta > span:first-child \{[^}]*text-overflow: ellipsis;/);
    expect(css).toMatch(/\.tasks-app \.today \.meta \.md \{[^}]*flex: none;/);
  });

  it('shows the timeline, and clicking a bar opens the entry form', async () => {
    const { container } = await setup();
    expect(container.querySelector('[data-slot="timeline"]')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Next two weeks' })).toBeTruthy();
    await click(container.querySelector('.tl .b[data-entry="coauthor"]')!);
    expect(container.querySelector('.panel')).not.toBeNull();
    expect(screen.getByDisplayValue('Sample coauthor')).toBeTruthy();
  });

  it('with addMode="panel" on a wide window shows the side panel and no Add button', async () => {
    window.matchMedia = ((query: string) => ({
      media: query,
      matches: query === '(min-width: 1000px)',
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    await setup(sampleSnapshot(), TODAY, 'panel');
    expect(screen.getByRole('heading', { name: 'Add a task' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
  });

  it('with addMode="panel" and no matchMedia at all, keeps the Add button', async () => {
    Object.defineProperty(window, 'matchMedia', { value: undefined, configurable: true, writable: true });
    await setup(sampleSnapshot(), TODAY, 'panel');
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Add a task' })).toBeNull();
  });
});
