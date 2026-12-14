import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App, { ErrorBanner } from './App';
import { useTasks, type Tasks } from '../useTasks';
import { demoAuth, type Auth } from '../auth';
import { DEFAULT_AREAS, demoSnapshot, memoryStore } from '../store/memory';
import type { Store } from '../store/store';
import type { Entry, Snapshot } from '../types';
import type { SnapshotCache } from '../offline';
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
  localStorage.clear();
  // Remove any matchMedia stub so later tests see a narrow (jsdom) window.
  delete (window as { matchMedia?: unknown }).matchMedia;
});

// Installs a matchMedia stub whose (min-width: 1000px) answer can be flipped later.
function stubWidth(wide: boolean) {
  const listeners = new Set<() => void>();
  let isWide = wide;
  window.matchMedia = ((query: string) => ({
    media: query,
    get matches() {
      return query === '(min-width: 1000px)' ? isWide : false;
    },
    onchange: null,
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
    addListener: (f: () => void) => listeners.add(f),
    removeListener: (f: () => void) => listeners.delete(f),
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return async (next: boolean) => {
    // Let the page's effects subscribe first, then report the new width.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    isWide = next;
    act(() => listeners.forEach((f) => f()));
  };
}

describe('add panel', () => {
  async function renderApp() {
    const store = memoryStore(demoSnapshot(TODAY));
    const view = render(<App store={store} auth={demoAuth()} now={now} />);
    await waitFor(() => expect(view.container.querySelector('[data-page="today"]')).not.toBeNull());
    return { store, ...view };
  }
  // The visible text field (a hidden add form may stay mounted while an entry is edited).
  const textField = () => screen.getByRole('textbox', { name: 'Text' }) as HTMLInputElement;
  const wrap = (c: Element) => c.querySelector('.wrap') as HTMLElement;

  it('on a wide window with default prefs shows the add form in a side panel and no Add button', async () => {
    stubWidth(true);
    await renderApp();
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Add a task' })).toBeTruthy();
    expect(textField().value).toBe('');
    expect(screen.getByRole('button', { name: 'Use Add button' })).toBeTruthy();
  });

  it('adding a task saves it, clears the text, keeps project and kind, and refocuses the text field', async () => {
    stubWidth(true);
    const { store } = await renderApp();
    await act(async () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Project' }), { target: { value: 'demo-p2' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Waiting' }));
    });
    fireEvent.input(textField(), { target: { value: 'Sample reply from Paper B coauthor' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    const saved = (await store.load()).entries.find((e) => e.text === 'Sample reply from Paper B coauthor');
    expect(saved).toMatchObject({ projectId: 'demo-p2', kind: 'waiting', start: TODAY });
    expect(screen.getByRole('heading', { name: 'Add a task' })).toBeTruthy();
    // The form resets once the save has gone through.
    await waitFor(() => expect(textField().value).toBe(''));
    await waitFor(() => expect(document.activeElement).toBe(textField()));
    expect((screen.getByRole('combobox', { name: 'Project' }) as HTMLSelectElement).value).toBe('demo-p2');
    expect(screen.getByRole('button', { name: 'Waiting' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Edit: Sample reply from Paper B coauthor' })).toBeTruthy();
  });

  it('clicking an entry loads it for editing; Cancel returns to the add form', async () => {
    stubWidth(true);
    await renderApp();
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Edit: Review Manuscript 1' })[0]);
    });
    expect(screen.getByRole('heading', { name: 'Edit task' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Add a task' })).toBeNull();
    expect(textField().value).toBe('Review Manuscript 1');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    });
    expect(screen.getByRole('heading', { name: 'Add a task' })).toBeTruthy();
    expect(textField().value).toBe('');
  });

  it('saving an edit returns the panel to the add form', async () => {
    stubWidth(true);
    const { store } = await renderApp();
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Edit: Review Manuscript 1' })[0]);
    });
    fireEvent.input(textField(), { target: { value: 'Review Manuscript 1, revised' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    expect((await store.load()).entries.find((e) => e.id === 'demo-e8')!.text).toBe('Review Manuscript 1, revised');
    expect(screen.getByRole('heading', { name: 'Add a task' })).toBeTruthy();
  });

  it('switching to button mode shows the Add button and is stored; switching back restores the panel', async () => {
    stubWidth(true);
    await renderApp();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Use Add button' }));
    });
    expect(localStorage.getItem('tasks.addMode')).toBe('button');
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Add a task' })).toBeNull();
    expect(screen.queryByLabelText('Text')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Use side panel' }));
    });
    expect(localStorage.getItem('tasks.addMode')).toBe('panel');
    expect(screen.getByRole('heading', { name: 'Add a task' })).toBeTruthy();
  });

  it('restores button mode from storage', async () => {
    stubWidth(true);
    localStorage.setItem('tasks.addMode', 'button');
    await renderApp();
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Use side panel' })).toBeTruthy();
  });

  it('a narrow window uses the Add button even in panel mode, and follows width changes', async () => {
    const setWide = stubWidth(false);
    await renderApp();
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Add a task' })).toBeNull();
    await setWide(true);
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Add a task' })).toBeTruthy();
  });

  it('widens the page only while the side panel shows', async () => {
    const setWide = stubWidth(true);
    const { container } = await renderApp();
    expect(wrap(container).classList.contains('wide')).toBe(true);
    // The top bar sits inside the same widened wrapper.
    expect(container.querySelector('.wrap.wide > .bar')).not.toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Use Add button' }));
    });
    expect(wrap(container).classList.contains('wide')).toBe(false);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Use side panel' }));
    });
    expect(wrap(container).classList.contains('wide')).toBe(true);
    await setWide(false);
    expect(wrap(container).classList.contains('wide')).toBe(false);
  });

  it('keeps the normal width on the Projects tab', async () => {
    stubWidth(true);
    window.location.hash = '#projects';
    const { container } = render(<App store={memoryStore(demoSnapshot(TODAY))} auth={demoAuth()} now={now} />);
    await waitFor(() => expect(container.querySelector('[data-page="projects"]')).not.toBeNull());
    expect(wrap(container).classList.contains('wide')).toBe(false);
  });

  it('hides the add mode switch on a narrow window', async () => {
    const setWide = stubWidth(false);
    await renderApp();
    expect(screen.queryByRole('button', { name: 'Use Add button' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Use side panel' })).toBeNull();
    await setWide(true);
    expect(screen.getByRole('button', { name: 'Use Add button' })).toBeTruthy();
  });

  async function typeHalfTask() {
    await act(async () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Project' }), { target: { value: 'demo-p2' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Waiting' }));
    });
    fireEvent.input(textField(), { target: { value: 'Half-typed sample' } });
    fireEvent.input(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'Sample note' } });
  }

  function expectHalfTask() {
    expect(screen.getByRole('heading', { name: 'Add a task' })).toBeTruthy();
    expect(textField().value).toBe('Half-typed sample');
    expect((screen.getByRole('textbox', { name: 'Note' }) as HTMLTextAreaElement).value).toBe('Sample note');
    expect((screen.getByRole('combobox', { name: 'Project' }) as HTMLSelectElement).value).toBe('demo-p2');
    expect(screen.getByRole('button', { name: 'Waiting' }).getAttribute('aria-pressed')).toBe('true');
  }

  it('keeps what was typed in the add form while an entry is edited and cancelled', async () => {
    stubWidth(true);
    await renderApp();
    await typeHalfTask();
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Edit: Review Manuscript 1' })[0]);
    });
    expect(textField().value).toBe('Review Manuscript 1');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    });
    expectHalfTask();
  });

  it('keeps what was typed in the add form while an entry is edited and saved', async () => {
    stubWidth(true);
    const { store } = await renderApp();
    await typeHalfTask();
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Edit: Review Manuscript 1' })[0]);
    });
    fireEvent.input(textField(), { target: { value: 'Review Manuscript 1, revised' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    expect((await store.load()).entries.find((e) => e.id === 'demo-e8')!.text).toBe('Review Manuscript 1, revised');
    expectHalfTask();
  });

  it('keeps the typed text when an add fails to save', async () => {
    stubWidth(true);
    const { store } = await renderApp();
    await typeHalfTask();
    store.failNext();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    await waitFor(() =>
      expect(screen.getByText('Could not save. Check your connection and try again.')).toBeTruthy(),
    );
    expectHalfTask();
    expect((await store.load()).entries.some((e) => e.text === 'Half-typed sample')).toBe(false);
  });
});

describe('text size', () => {
  async function renderApp() {
    const store = memoryStore(demoSnapshot(TODAY));
    const view = render(<App store={store} auth={demoAuth()} now={now} />);
    await waitFor(() => expect(view.container.querySelector('[data-page="today"]')).not.toBeNull());
    return view;
  }
  const scaleOf = (c: Element) => (c.querySelector('.tasks-app') as HTMLElement).style.getPropertyValue('--scale');
  const smaller = () => screen.getByRole('button', { name: 'Smaller text' }) as HTMLButtonElement;
  const larger = () => screen.getByRole('button', { name: 'Larger text' }) as HTMLButtonElement;

  it('starts at the default step with A- and A+ in the top bar; the date is the page heading below it', async () => {
    const { container } = await renderApp();
    expect(scaleOf(container)).toBe('1.075');
    expect(smaller().textContent).toBe('A-');
    expect(larger().textContent).toBe('A+');
    const date = screen.getByText('Tuesday, December 15');
    expect(larger().compareDocumentPosition(date) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(larger().closest('.bar')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Tuesday, December 15' })).toBe(date);
  });

  it('each button moves one step and stores it; the ends disable their button', async () => {
    const { container } = await renderApp();
    fireEvent.click(larger());
    expect(scaleOf(container)).toBe('1.15');
    expect(localStorage.getItem('tasks.textScale')).toBe('1.15');
    fireEvent.click(larger());
    fireEvent.click(larger());
    expect(scaleOf(container)).toBe('1.45');
    expect(larger().disabled).toBe(true);
    fireEvent.click(smaller());
    fireEvent.click(smaller());
    fireEvent.click(smaller());
    fireEvent.click(smaller());
    fireEvent.click(smaller());
    expect(scaleOf(container)).toBe('0.9');
    expect(localStorage.getItem('tasks.textScale')).toBe('0.9');
    expect(smaller().disabled).toBe(true);
    expect(larger().disabled).toBe(false);
  });

  it('restores the stored step on load', async () => {
    localStorage.setItem('tasks.textScale', '1.45');
    const { container } = await renderApp();
    expect(scaleOf(container)).toBe('1.45');
    expect(larger().disabled).toBe(true);
  });

  it('an invalid stored step gives the default', async () => {
    localStorage.setItem('tasks.textScale', '7');
    const { container } = await renderApp();
    expect(scaleOf(container)).toBe('1.075');
  });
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
      deleteArea: () => Promise.resolve(),
      deleteProject: () => Promise.resolve(),
      apply: () => Promise.resolve(),
    };
    render(<App store={store} auth={demoAuth()} now={now} />);
    await waitFor(() =>
      expect(screen.getByText('Could not load your tasks. Check your connection and reload.')).toBeTruthy(),
    );
  });

  describe('offline viewing', () => {
    const DEC13 = () => new Date('2026-12-13T18:00:00Z');
    function memoryCache(initial: Snapshot | null): SnapshotCache & { saved: Snapshot | null } {
      const c = {
        saved: initial,
        read: () => c.saved,
        write: (s: Snapshot) => {
          c.saved = s;
        },
        clear: () => {
          c.saved = null;
        },
      };
      return c;
    }
    // A store that cannot reach the server until reconnect() is called.
    function flakyStore() {
      const inner = memoryStore(sampleSnapshot());
      let up = false;
      const apply = vi.fn(inner.apply);
      const store: Store = {
        ...inner,
        load: () => (up ? inner.load() : Promise.reject(new Error('offline'))),
        apply,
      };
      return { store, apply, reconnect: () => (up = true) };
    }

    it('shows the saved copy read-only when the server cannot be reached', async () => {
      const { store, apply } = flakyStore();
      render(<App store={store} auth={demoAuth()} cache={memoryCache(sampleSnapshot())} now={DEC13} />);
      expect(await screen.findByRole('status')).toBeTruthy();
      expect(screen.getByText(/Offline, viewing only/)).toBeTruthy();
      const box = await screen.findByRole('checkbox', { name: 'Mark done: Sample carry' });
      await act(async () => {
        fireEvent.click(box);
      });
      expect(screen.getByText('You are offline. Changes are off until the connection returns.')).toBeTruthy();
      expect(apply).not.toHaveBeenCalled();
      expect((box as HTMLInputElement).checked).toBe(false);
    });

    it('still shows the load error when there is no saved copy', async () => {
      const { store } = flakyStore();
      render(<App store={store} auth={demoAuth()} cache={memoryCache(null)} now={DEC13} />);
      await waitFor(() =>
        expect(screen.getByText('Could not load your tasks. Check your connection and reload.')).toBeTruthy(),
      );
      expect(screen.queryByText(/Offline, viewing only/)).toBeNull();
    });

    it('reloads and allows changes again when the connection returns', async () => {
      const { store, reconnect } = flakyStore();
      render(<App store={store} auth={demoAuth()} cache={memoryCache(sampleSnapshot())} now={DEC13} />);
      await screen.findByText(/Offline, viewing only/);
      reconnect();
      await act(async () => {
        window.dispatchEvent(new Event('online'));
      });
      await waitFor(() => expect(screen.queryByText(/Offline, viewing only/)).toBeNull());
    });

    it('saves each load and each change to the cache, and clears it on sign-out', async () => {
      const store = memoryStore(sampleSnapshot());
      const cache = memoryCache(null);
      render(<App store={store} auth={demoAuth()} cache={cache} now={DEC13} />);
      const box = await screen.findByRole('checkbox', { name: 'Mark done: Sample carry' });
      expect(cache.saved).not.toBeNull();
      await act(async () => {
        fireEvent.click(box);
      });
      await waitFor(() => expect(cache.saved!.entries.find((e) => e.text === 'Sample carry')?.closedOn).toBe('2026-12-13'));
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(cache.saved).toBeNull();
    });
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

  it('keeps a later change on screen when an earlier overlapping save fails', async () => {
    const store = memoryStore(demoSnapshot(TODAY));
    let tasks!: Tasks;
    function Harness() {
      tasks = useTasks(store, 'America/Chicago', now);
      return null;
    }
    render(<Harness />);
    await waitFor(() => expect(tasks.snapshot).not.toBeNull());
    const [e0, e1] = tasks.snapshot!.entries;

    store.failNext();
    await act(async () => {
      const first = tasks.change({ entries: [{ ...e0, text: 'First change' }] });
      const second = tasks.change({ entries: [{ ...e1, text: 'Second change' }] });
      await Promise.all([first, second]);
    });

    expect(tasks.error).toBe('Could not save. Check your connection and try again.');
    expect(tasks.snapshot!.entries.find((e) => e.id === e0.id)!.text).toBe(e0.text);
    expect(tasks.snapshot!.entries.find((e) => e.id === e1.id)!.text).toBe('Second change');
    const saved = await store.load();
    expect(saved.entries.find((e) => e.id === e0.id)!.text).toBe(e0.text);
    expect(saved.entries.find((e) => e.id === e1.id)!.text).toBe('Second change');
  });

  it('shows what the store holds after a half-applied change fails', async () => {
    const inner = memoryStore(demoSnapshot(TODAY));
    // The first request of the change lands, the second fails.
    const store: Store = {
      ...inner,
      apply: async (c) => {
        await inner.apply({ entries: c.entries });
        throw new Error('offline');
      },
    };
    let tasks!: Tasks;
    function Harness() {
      tasks = useTasks(store, 'America/Chicago', now);
      return null;
    }
    render(<Harness />);
    await waitFor(() => expect(tasks.snapshot).not.toBeNull());
    const e0 = tasks.snapshot!.entries[0];
    await act(async () => {
      await tasks.change({ entries: [{ ...e0, text: 'Saved part' }], deleteEntryIds: ['demo-e2'] });
    });
    expect(tasks.error).toBe('Could not save. Check your connection and try again.');
    expect(tasks.snapshot).toEqual(await inner.load());
    expect(tasks.snapshot!.entries.some((e) => e.id === 'demo-e2')).toBe(true);
  });

  it('keeps the pre-change snapshot when the reload after a failed save also fails', async () => {
    const inner = memoryStore(demoSnapshot(TODAY));
    let loads = 0;
    const store: Store = {
      ...inner,
      load: () => (++loads === 1 ? inner.load() : Promise.reject(new Error('offline'))),
      apply: () => Promise.reject(new Error('offline')),
    };
    let tasks!: Tasks;
    function Harness() {
      tasks = useTasks(store, 'America/Chicago', now);
      return null;
    }
    render(<Harness />);
    await waitFor(() => expect(tasks.snapshot).not.toBeNull());
    const before = structuredClone(tasks.snapshot);
    await act(async () => {
      await tasks.change({ entries: [{ ...tasks.snapshot!.entries[0], text: 'Changed text' }] });
    });
    expect(tasks.error).toBe('Could not save. Check your connection and try again.');
    expect(tasks.snapshot).toEqual(before);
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

  it('deleteArea removes the area locally and in the store and renumbers the rest', async () => {
    const store = memoryStore(demoSnapshot(TODAY));
    let tasks!: Tasks;
    function Harness() {
      tasks = useTasks(store, 'America/Chicago', now);
      return null;
    }
    render(<Harness />);
    await waitFor(() => expect(tasks.snapshot).not.toBeNull());
    // Empty the first area so it can go, then delete it.
    const first = tasks.snapshot!.areas.find((a) => a.position === 0)!;
    const moved = tasks.snapshot!.projects
      .filter((p) => p.areaId === first.id)
      .map((p) => ({ ...p, areaId: 'demo-a6' }));
    await act(async () => {
      await tasks.saveProjects(moved);
      await tasks.deleteArea(first.id);
    });
    expect(tasks.error).toBeNull();
    const byPos = (xs: { name: string; position: number }[]) =>
      [...xs].sort((a, b) => a.position - b.position).map((a) => [a.name, a.position]);
    const expected = [['Teaching', 0], ['Service', 1], ['Journal Review', 2], ['SIOP', 3], ['Mentoring', 4]];
    expect(byPos(tasks.snapshot!.areas)).toEqual(expected);
    expect(byPos((await store.load()).areas)).toEqual(expected);
  });

  it('deleteArea of an area with projects shows the save error and keeps the area', async () => {
    const store = memoryStore(demoSnapshot(TODAY));
    let tasks!: Tasks;
    function Harness() {
      tasks = useTasks(store, 'America/Chicago', now);
      return null;
    }
    render(<Harness />);
    await waitFor(() => expect(tasks.snapshot).not.toBeNull());
    const before = structuredClone(tasks.snapshot);
    await act(async () => {
      await tasks.deleteArea('demo-a1');
    });
    expect(tasks.error).toBe('Could not save. Check your connection and try again.');
    expect(tasks.snapshot).toEqual(before);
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

  it('refreshes today on window focus and every minute, and stops the timer on unmount', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      let current = NOW;
      const store = memoryStore(demoSnapshot(TODAY));
      let tasks!: Tasks;
      function Harness() {
        tasks = useTasks(store, 'America/Chicago', () => current);
        return null;
      }
      const { unmount } = render(<Harness />);
      expect(tasks.today).toBe(TODAY);
      current = new Date('2026-12-16T18:00:00Z');
      act(() => {
        window.dispatchEvent(new Event('focus'));
      });
      expect(tasks.today).toBe('2026-12-16');
      current = new Date('2026-12-17T18:00:00Z');
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(tasks.today).toBe('2026-12-17');
      expect(vi.getTimerCount()).toBe(1);
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
