import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import App, { ErrorBanner } from './App';
import { useTasks, type Tasks } from '../useTasks';
import { demoAuth, type Auth } from '../auth';
import { DEFAULT_AREAS, demoSnapshot, memoryStore } from '../store/memory';
import type { Store } from '../store/store';
import type { Entry } from '../types';
import { sampleSnapshot } from '../fixtures';

// 2026-12-15 18:00 UTC is Tuesday, December 15 in America/Chicago.
const NOW = new Date('2026-12-15T18:00:00Z');
const now = () => NOW;
const TODAY = '2026-12-15';

function signedOutAuth(): Auth {
  return {
    signIn: () => Promise.resolve('Invalid login credentials'),
    signOut: () => Promise.resolve(),
    onChange(cb) {
      cb(false);
      return () => {};
    },
  };
}

afterEach(() => {
  cleanup();
  window.location.hash = '';
});

describe('App', () => {
  it('renders the Today tab and the long date with demo auth and a seeded store', async () => {
    const store = memoryStore(demoSnapshot(TODAY));
    const { container } = render(<App store={store} auth={demoAuth()} now={now} />);
    await waitFor(() => expect(container.querySelector('[data-page="today"]')).not.toBeNull());
    expect(screen.getByText('Tasks')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Today' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Projects' })).toBeTruthy();
    expect(screen.getByText('Tuesday, December 15')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  it('switches to the Projects tab on #projects', async () => {
    window.location.hash = '#projects';
    const store = memoryStore(demoSnapshot(TODAY));
    const { container } = render(<App store={store} auth={demoAuth()} now={now} />);
    await waitFor(() => expect(container.querySelector('[data-page="projects"]')).not.toBeNull());
    expect(container.querySelector('[data-page="today"]')).toBeNull();
  });

  it('renders the sign-in form and no task text when signed out', async () => {
    const store = memoryStore(demoSnapshot(TODAY));
    const { container } = render(<App store={store} auth={signedOutAuth()} now={now} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy());
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByLabelText('Password')).toBeTruthy();
    expect(container.textContent).not.toContain('Paper A');
    expect(container.querySelector('[data-page]')).toBeNull();
  });

  it('shows the load error when the initial load fails', async () => {
    const store: Store = {
      load: () => Promise.reject(new Error('offline')),
      saveAreas: () => Promise.resolve(),
      saveProjects: () => Promise.resolve(),
      apply: () => Promise.resolve(),
    };
    render(<App store={store} auth={demoAuth()} now={now} />);
    await waitFor(() =>
      expect(screen.getByText('Could not load your tasks. Check your connection and reload.')).toBeTruthy(),
    );
  });

  it('shows the save error and unticks the checkbox again when ticking a to-do fails', async () => {
    const store = memoryStore(sampleSnapshot());
    render(<App store={store} auth={demoAuth()} now={() => new Date('2026-12-13T18:00:00Z')} />);
    const box = (await screen.findByRole('checkbox', { name: 'Mark done: Sample carry' })) as HTMLInputElement;
    store.failNext();
    await act(async () => {
      fireEvent.click(box);
    });
    await waitFor(() =>
      expect(screen.getByText('Could not save. Check your connection and try again.')).toBeTruthy(),
    );
    const after = screen.getByRole('checkbox', { name: 'Mark done: Sample carry' }) as HTMLInputElement;
    expect(after.checked).toBe(false);
    expect((await store.load()).entries.find((e) => e.id === 'carry')!.closedOn).toBeNull();
  });
});

describe('useTasks', () => {
  it('rolls back and shows the save error when a change fails', async () => {
    const store = memoryStore(demoSnapshot(TODAY));
    let tasks!: Tasks;
    function Harness() {
      tasks = useTasks(store, 'America/Chicago', now);
      return <ErrorBanner error={tasks.error} onDismiss={tasks.dismissError} />;
    }
    render(<Harness />);
    await waitFor(() => expect(tasks.snapshot).not.toBeNull());
    const before = structuredClone(tasks.snapshot);

    store.failNext();
    const entry: Entry = { ...tasks.snapshot!.entries[0], text: 'Changed text' };
    await act(async () => {
      await tasks.change({ entries: [entry] });
    });

    expect(screen.getByText('Could not save. Check your connection and try again.')).toBeTruthy();
    expect(tasks.snapshot).toEqual(before);
    expect(await store.load()).toEqual(before);

    act(() => screen.getByRole('button', { name: 'Dismiss' }).click());
    expect(tasks.error).toBeNull();
    expect(screen.queryByText('Could not save. Check your connection and try again.')).toBeNull();
  });

  it('applies a successful change locally and in the store', async () => {
    const store = memoryStore(demoSnapshot(TODAY));
    let tasks!: Tasks;
    function Harness() {
      tasks = useTasks(store, 'America/Chicago', now);
      return null;
    }
    render(<Harness />);
    await waitFor(() => expect(tasks.snapshot).not.toBeNull());
    const entry: Entry = { ...tasks.snapshot!.entries[0], text: 'Changed text' };
    await act(async () => {
      await tasks.change({ entries: [entry] });
    });
    expect(tasks.snapshot!.entries[0].text).toBe('Changed text');
    expect((await store.load()).entries[0].text).toBe('Changed text');
    expect(tasks.error).toBeNull();
  });

  it('creates the five default areas when the store is empty', async () => {
    const store = memoryStore();
    let tasks!: Tasks;
    function Harness() {
      tasks = useTasks(store, 'America/Chicago', now);
      return null;
    }
    render(<Harness />);
    await waitFor(() => expect(tasks.snapshot).not.toBeNull());
    const saved = await store.load();
    expect(saved.areas.map((a) => a.name)).toEqual(DEFAULT_AREAS);
    expect(saved.areas.map((a) => a.position)).toEqual([0, 1, 2, 3, 4]);
    expect(tasks.snapshot!.areas).toEqual(saved.areas);
  });

  it('refreshes today when the tab becomes visible again', async () => {
    let current = NOW;
    const store = memoryStore(demoSnapshot(TODAY));
    let tasks!: Tasks;
    function Harness() {
      tasks = useTasks(store, 'America/Chicago', () => current);
      return null;
    }
    render(<Harness />);
    expect(tasks.today).toBe(TODAY);
    current = new Date('2026-12-16T18:00:00Z');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(tasks.today).toBe('2026-12-16');
  });
});
