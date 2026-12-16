import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { sampleSnapshot } from '../fixtures';
import { memoryStore } from '../store/memory';
import type { Snapshot } from '../types';
import { useTasks } from '../useTasks';
import { CalendarLink, ProjectsPage } from './ProjectsPage';
import { memoryFeed } from '../feed';

// 18:00 UTC is midday in America/Chicago on the same day.
const at = (day: string) => () => new Date(`${day}T18:00:00Z`);
const TODAY = '2026-12-13';

afterEach(() => {
  cleanup();
});

async function setup(snapshot: Snapshot = sampleSnapshot()) {
  const store = memoryStore(snapshot);
  function Harness() {
    const tasks = useTasks(store, 'America/Chicago', at(TODAY));
    return <ProjectsPage tasks={tasks} />;
  }
  const view = render(<Harness />);
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Research' })).toBeTruthy());
  return { store, ...view };
}

async function click(el: Element) {
  await act(async () => {
    fireEvent.click(el);
  });
}

async function type(el: Element, value: string) {
  await act(async () => {
    fireEvent.input(el, { target: { value } });
  });
}

async function key(el: Element, k: string) {
  await act(async () => {
    fireEvent.keyDown(el, { key: k });
  });
}

const button = (name: string) => screen.getByRole('button', { name });

function projectNames(category: string): string[] {
  const section = screen.getByRole('region', { name: category });
  return [...section.querySelectorAll('.pj-name')].map((n) => n.textContent ?? '');
}

describe('ProjectsPage', () => {
  it('lists projects under their category with a count of open entries', async () => {
    await setup();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Research', 'Teaching']);
    expect(projectNames('Research')).toEqual(['Paper A']);
    expect(projectNames('Teaching')).toEqual(['Course 101']);
    // p1: overdue, reviews, carry, later, otherDay, seminar, irb, waitLater (series ended 12/08).
    const research = screen.getByRole('region', { name: 'Research' });
    expect(within(research).getByText('8 open')).toBeTruthy();
  });

  it('shows no count when a project has no open entries', async () => {
    const s = sampleSnapshot();
    s.entries = s.entries.filter((e) => e.projectId !== 'p2' || e.closedOn !== null);
    await setup(s);
    const teaching = screen.getByRole('region', { name: 'Teaching' });
    expect(teaching.querySelector('.pj-count')).toBeNull();
  });

  it('adding a project saves it with the next position in its category', async () => {
    const { store } = await setup();
    await click(button('Add project to Research'));
    const field = screen.getByRole('textbox', { name: 'New project name' });
    await type(field, '  Paper B  ');
    await key(field, 'Enter');
    const added = (await store.load()).projects.find((p) => p.name === 'Paper B')!;
    expect(added).toMatchObject({ areaId: 'a1', position: 2, archived: false });
    expect(added.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(projectNames('Research')).toEqual(['Paper A', 'Paper B']);
  });

  it('the first project in an empty category gets position 0', async () => {
    const { store } = await setup();
    await click(button('Add category'));
    const field = screen.getByRole('textbox', { name: 'New category name' });
    await type(field, 'Service');
    await click(button('Save'));
    const area = (await store.load()).areas.find((a) => a.name === 'Service')!;
    expect(area.position).toBe(2);
    await click(button('Add project to Service'));
    await type(screen.getByRole('textbox', { name: 'New project name' }), 'Committee');
    await click(button('Save'));
    expect((await store.load()).projects.find((p) => p.name === 'Committee')).toMatchObject({
      areaId: area.id,
      position: 0,
    });
  });

  it('move up swaps positions with the neighbor; the archived project keeps its place', async () => {
    const s = sampleSnapshot();
    s.projects.push({ id: 'p4', areaId: 'a1', name: 'Paper B', position: 2, archived: false });
    const { store } = await setup(s);
    expect((button('Move Paper A up') as HTMLButtonElement).disabled).toBe(true);
    expect((button('Move Paper B down') as HTMLButtonElement).disabled).toBe(true);
    await click(button('Move Paper B up'));
    const pos = Object.fromEntries((await store.load()).projects.map((p) => [p.id, p.position]));
    expect(pos).toMatchObject({ p4: 0, p3: 1, p1: 2 });
    expect(projectNames('Research')).toEqual(['Paper B', 'Paper A']);
  });

  it('moves a category down', async () => {
    const { store } = await setup();
    expect((button('Move Research up') as HTMLButtonElement).disabled).toBe(true);
    await click(button('Move Research down'));
    const areas = (await store.load()).areas;
    expect(areas.find((a) => a.id === 'a1')!.position).toBe(1);
    expect(areas.find((a) => a.id === 'a2')!.position).toBe(0);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Teaching', 'Research']);
  });

  it('moves a project to another category, last there, and renumbers the category it left', async () => {
    const s = sampleSnapshot();
    s.projects.push({ id: 'p4', areaId: 'a1', name: 'Paper B', position: 2, archived: false });
    const { store } = await setup(s);
    await act(async () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Move Paper A to another category' }), {
        target: { value: 'a2' },
      });
    });
    const pos = Object.fromEntries((await store.load()).projects.map((p) => [p.id, [p.areaId, p.position]]));
    expect(pos).toMatchObject({ p1: ['a2', 1], p3: ['a1', 0], p4: ['a1', 1], p2: ['a2', 0] });
    expect(projectNames('Teaching')).toEqual(['Course 101', 'Paper A']);
    expect(projectNames('Research')).toEqual(['Paper B']);
  });

  it('archive sets archived: true and the project leaves the default list; unarchive brings it back', async () => {
    const { store } = await setup();
    await click(button('Archive Paper A'));
    const p1 = (await store.load()).projects.find((p) => p.id === 'p1')!;
    expect(p1).toMatchObject({ archived: true, position: 0 });
    expect(projectNames('Research')).toEqual([]);

    await click(screen.getByRole('checkbox', { name: 'Show archived' }));
    expect(projectNames('Research')).toEqual(['Paper A', 'Paper Z']);
    await click(button('Unarchive Paper A'));
    expect((await store.load()).projects.find((p) => p.id === 'p1')).toMatchObject({ archived: false, position: 0 });

    await click(screen.getByRole('checkbox', { name: 'Show archived' }));
    expect(projectNames('Research')).toEqual(['Paper A']);
  });

  it('renames a project inline with Enter', async () => {
    const { store } = await setup();
    await click(button('Rename Paper A'));
    const field = screen.getByRole('textbox', { name: 'Name of Paper A' });
    await type(field, 'Paper A2');
    await key(field, 'Enter');
    expect((await store.load()).projects.find((p) => p.id === 'p1')!.name).toBe('Paper A2');
    expect(projectNames('Research')).toEqual(['Paper A2']);
  });

  it('Escape cancels a rename', async () => {
    const { store } = await setup();
    await click(button('Rename Teaching'));
    const field = screen.getByRole('textbox', { name: 'Name of Teaching' });
    await type(field, 'Classes');
    await key(field, 'Escape');
    expect((await store.load()).areas.find((a) => a.id === 'a2')!.name).toBe('Teaching');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('renames a category', async () => {
    const { store } = await setup();
    await click(button('Rename Teaching'));
    await type(screen.getByRole('textbox', { name: 'Name of Teaching' }), 'Classes');
    await click(button('Save'));
    expect((await store.load()).areas.find((a) => a.id === 'a2')!.name).toBe('Classes');
    expect(screen.getByRole('heading', { name: 'Classes' })).toBeTruthy();
  });

  it('renaming to an empty name is refused and keeps the old name', async () => {
    const { store } = await setup();
    await click(button('Rename Paper A'));
    const field = screen.getByRole('textbox', { name: 'Name of Paper A' });
    await type(field, '   ');
    await click(button('Save'));
    expect(screen.getByText('Enter a name.')).toBeTruthy();
    expect((await store.load()).projects.find((p) => p.id === 'p1')!.name).toBe('Paper A');
    await click(button('Cancel'));
    expect(projectNames('Research')).toEqual(['Paper A']);
  });

  it('never says "area" in its text, labels, or titles', async () => {
    const { container } = await setup();
    await click(screen.getByRole('checkbox', { name: 'Show archived' }));
    await click(button('Add category'));
    const said = [
      container.textContent ?? '',
      ...[...container.querySelectorAll('[aria-label], [title]')].flatMap((el) => [
        el.getAttribute('aria-label') ?? '',
        el.getAttribute('title') ?? '',
      ]),
    ].join(' ');
    expect(said).not.toMatch(/area/i);
  });

  it('Delete is disabled, with a reason, while a category has projects, archived ones included', async () => {
    const s = sampleSnapshot();
    // Teaching keeps only an archived project.
    s.projects = s.projects.map((p) => (p.id === 'p2' ? { ...p, archived: true } : p));
    await setup(s);
    for (const name of ['Delete Research', 'Delete Teaching']) {
      const del = button(name) as HTMLButtonElement;
      expect(del.disabled).toBe(true);
      expect(del.title).toBe('Move or delete its projects before deleting.');
    }
  });

  it('Delete on a project asks first, naming how many entries go with it; Cancel keeps it', async () => {
    const s = sampleSnapshot();
    const n = s.entries.filter((e) => e.projectId === 'p1').length;
    await setup(s);
    await click(button('Delete Paper A'));
    expect(screen.getByText(`Delete Paper A and its ${n} entries? This cannot be undone.`)).toBeTruthy();
    await click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Paper A')).toBeTruthy();
    expect(screen.queryByText(/This cannot be undone/)).toBeNull();
  });

  it('confirming removes the project, its entries, and their occurrences, and renumbers the category', async () => {
    const s = sampleSnapshot();
    const gone = new Set(s.entries.filter((e) => e.projectId === 'p1').map((e) => e.id));
    const { store } = await setup(s);
    await click(button('Delete Paper A'));
    await click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.queryByText('Paper A')).toBeNull();
    const saved = await store.load();
    expect(saved.projects.map((p) => p.id).sort()).toEqual(['p2', 'p3']);
    expect(saved.projects.find((p) => p.id === 'p3')!.position).toBe(0);
    expect(saved.entries.some((e) => gone.has(e.id))).toBe(false);
    expect(saved.occurrences.some((o) => gone.has(o.entryId))).toBe(false);
    expect(saved.entries.length).toBeGreaterThan(0);
  });

  it('archived projects can be deleted too', async () => {
    const { store } = await setup();
    await click(screen.getByLabelText('Show archived'));
    await click(button('Delete Paper Z'));
    expect(screen.getByText('Delete Paper Z and its 3 entries? This cannot be undone.')).toBeTruthy();
    await click(screen.getByRole('button', { name: 'Delete' }));
    expect((await store.load()).projects.map((p) => p.id).sort()).toEqual(['p1', 'p2']);
  });

  it('a project with no entries gets the short question', async () => {
    await setup();
    await click(button('Add project to Teaching'));
    await type(screen.getByLabelText('New project name'), 'Course 202');
    await key(screen.getByLabelText('New project name'), 'Enter');
    await click(button('Delete Course 202'));
    expect(screen.getByText('Delete Course 202?')).toBeTruthy();
  });

  function withEmptyCategory(): Snapshot {
    const s = sampleSnapshot();
    // Research 0, Mentoring 1 (empty), Teaching 2.
    s.areas = [
      { id: 'a1', name: 'Research', position: 0 },
      { id: 'a3', name: 'Mentoring', position: 1 },
      { id: 'a2', name: 'Teaching', position: 2 },
    ];
    return s;
  }

  it('deleting an empty category asks inline, then removes it and renumbers the rest', async () => {
    const { store } = await setup(withEmptyCategory());
    const del = button('Delete Mentoring') as HTMLButtonElement;
    expect(del.disabled).toBe(false);
    expect(del.title).toBe('');
    await click(del);
    const region = screen.getByRole('region', { name: 'Mentoring' });
    expect(within(region).getByText('Delete Mentoring?')).toBeTruthy();
    await click(within(region).getByRole('button', { name: 'Delete' }));
    expect(screen.queryByRole('region', { name: 'Mentoring' })).toBeNull();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Research', 'Teaching']);
    const areas = (await store.load()).areas;
    expect(areas.map((a) => [a.id, a.position]).sort()).toEqual([['a1', 0], ['a2', 1]]);
  });

  it('Cancel keeps the category', async () => {
    const { store } = await setup(withEmptyCategory());
    await click(button('Delete Mentoring'));
    await click(within(screen.getByRole('region', { name: 'Mentoring' })).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Delete Mentoring?')).toBeNull();
    expect(screen.getByRole('region', { name: 'Mentoring' })).toBeTruthy();
    expect((await store.load()).areas).toHaveLength(3);
  });
});

describe('CalendarLink', () => {
  it('makes a link, then replaces it only after confirming', async () => {
    const feed = memoryFeed();
    render(<CalendarLink feed={feed} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Make calendar link' }));
    const link = (await screen.findByRole('link', { name: 'Subscribe in Calendar' })) as HTMLAnchorElement;
    const first = link.getAttribute('href')!;
    expect(first).toMatch(/^webcal:\/\/demo\.invalid\/functions\/v1\/calendar\?token=[0-9a-f]{48}$/);
    fireEvent.click(screen.getByRole('button', { name: 'Make a new link' }));
    expect(screen.getByText('Make a new link? The old one stops working.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(link.getAttribute('href')).toBe(first);
    fireEvent.click(screen.getByRole('button', { name: 'Make a new link' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Make new link' }));
    });
    await waitFor(() => expect(screen.getByRole('link', { name: 'Subscribe in Calendar' }).getAttribute('href')).not.toBe(first));
  });

  it('shows an existing link without making one', async () => {
    const feed = memoryFeed();
    const url = await feed.renew();
    render(<CalendarLink feed={feed} />);
    expect((await screen.findByRole('link', { name: 'Subscribe in Calendar' })).getAttribute('href')).toBe(url);
  });
});
