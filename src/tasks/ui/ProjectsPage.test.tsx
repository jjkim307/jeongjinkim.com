import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { sampleSnapshot } from '../fixtures';
import { memoryStore } from '../store/memory';
import type { Snapshot } from '../types';
import { useTasks } from '../useTasks';
import { ProjectsPage } from './ProjectsPage';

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

function projectNames(area: string): string[] {
  const section = screen.getByRole('region', { name: area });
  return [...section.querySelectorAll('.pj-name')].map((n) => n.textContent ?? '');
}

describe('ProjectsPage', () => {
  it('lists projects under their area with a count of open entries', async () => {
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

  it('adding a project saves it with the next position in its area', async () => {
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

  it('the first project in an empty area gets position 0', async () => {
    const { store } = await setup();
    await click(button('Add area'));
    const field = screen.getByRole('textbox', { name: 'New area name' });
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

  it('moves an area down', async () => {
    const { store } = await setup();
    expect((button('Move Research up') as HTMLButtonElement).disabled).toBe(true);
    await click(button('Move Research down'));
    const areas = (await store.load()).areas;
    expect(areas.find((a) => a.id === 'a1')!.position).toBe(1);
    expect(areas.find((a) => a.id === 'a2')!.position).toBe(0);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Teaching', 'Research']);
  });

  it('moves a project to another area, last there, and renumbers the area it left', async () => {
    const s = sampleSnapshot();
    s.projects.push({ id: 'p4', areaId: 'a1', name: 'Paper B', position: 2, archived: false });
    const { store } = await setup(s);
    await act(async () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Move Paper A to another area' }), {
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

  it('renames an area', async () => {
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

  it('renders no control named Delete', async () => {
    await setup();
    await click(screen.getByRole('checkbox', { name: 'Show archived' }));
    expect(screen.queryAllByRole('button', { name: /delete/i })).toEqual([]);
  });
});
