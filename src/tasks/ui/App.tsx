import { useEffect, useState } from 'preact/hooks';
import './tasks.css';
import { demoAuth, supabaseAuth, type Auth } from '../auth';
import { getClient, isConfigured, SUPABASE_URL } from '../config';
import { memoryFeed, supabaseFeed, type Feed } from '../feed';
import { formatLong, todayIn } from '../dates';
import { localSnapshotCache, registerServiceWorker, type SnapshotCache } from '../offline';
import { demoSnapshot, memoryStore } from '../store/memory';
import type { Store } from '../store/store';
import { supabaseStore } from '../store/supabase';
import { useTasks, type Tasks } from '../useTasks';
import Login from './Login';
import { TEXT_SCALES, readAddMode, readTextScale, writeAddMode, writeTextScale, type AddMode } from './prefs';
import { ProjectsPage } from './ProjectsPage';
import { TodayPage, useWide } from './TodayPage';

const TIME_ZONE = 'America/Chicago';

type Tab = 'today' | 'projects';

function tabFromHash(): Tab {
  return window.location.hash === '#projects' ? 'projects' : 'today';
}

/** The one place that maps a tab to its page. */
function Page({ tab, tasks, addMode, feed }: { tab: Tab; tasks: Tasks; addMode: AddMode; feed?: Feed }) {
  if (tab === 'projects') return <ProjectsPage tasks={tasks} feed={feed} />;
  return <TodayPage tasks={tasks} addMode={addMode} />;
}

export function ErrorBanner({ error, onDismiss }: { error: string | null; onDismiss: () => void }) {
  if (!error) return null;
  return (
    <div class="banner" role="alert">
      <span>{error}</span>
      <button type="button" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
}

/** Text size: one step smaller or larger, each end disabling its button. */
function TextSize({ scale, onChange }: { scale: number; onChange: (scale: number) => void }) {
  const i = TEXT_SCALES.indexOf(scale);
  return (
    <span class="textsize">
      <button type="button" class="ts-down" aria-label="Smaller text" disabled={i <= 0}
        onClick={() => onChange(TEXT_SCALES[i - 1])}>
        A-
      </button>
      <button type="button" class="ts-up" aria-label="Larger text" disabled={i >= TEXT_SCALES.length - 1}
        onClick={() => onChange(TEXT_SCALES[i + 1])}>
        A+
      </button>
    </span>
  );
}

type View = { scale: number; setScale: (scale: number) => void };

/** Switches the Today page between the side panel and the Add button. */
function AddModeToggle({ mode, onChange }: { mode: AddMode; onChange: (mode: AddMode) => void }) {
  const label = mode === 'panel' ? 'Use Add button' : 'Use side panel';
  return (
    <button type="button" class="addmode" onClick={() => onChange(mode === 'panel' ? 'button' : 'panel')}>
      {label}
    </button>
  );
}

type Deps = { store: Store; auth: Auth; cache?: SnapshotCache; feed?: Feed };

function Shell({ deps, now, view }: { deps: Deps; now?: () => Date; view: View }) {
  const { store, auth, cache } = deps;
  const tasks = useTasks(store, TIME_ZONE, now, cache);
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [addMode, setAddModeState] = useState<AddMode>(readAddMode);
  const wide = useWide();
  // The Today page with its side panel gets a wider page.
  const sidePage = tab === 'today' && addMode === 'panel' && wide;
  const setAddMode = (mode: AddMode) => {
    setAddModeState(mode);
    writeAddMode(mode);
  };

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <div class={(sidePage ? 'wrap wide' : 'wrap') + (tasks.offline ? ' readonly' : '')}>
      <header class="bar">
        <b class="title">Tasks</b>
        <nav class="tabs">
          <a href="#today" class={tab === 'today' ? 'tab on' : 'tab'} aria-current={tab === 'today' ? 'page' : undefined}>
            Today
          </a>
          <a
            href="#projects"
            class={tab === 'projects' ? 'tab on' : 'tab'}
            aria-current={tab === 'projects' ? 'page' : undefined}
          >
            Projects
          </a>
        </nav>
        <span class="bar-tools">
          {tab === 'today' && wide && <AddModeToggle mode={addMode} onChange={setAddMode} />}
          <TextSize scale={view.scale} onChange={view.setScale} />
        </span>
        <button
          type="button"
          class="signout"
          onClick={() => {
            cache?.clear();
            void auth.signOut();
          }}
        >
          Sign out
        </button>
      </header>
      {tasks.offline && (
        <p class="offline" role="status">
          Offline, viewing only. Showing your tasks as of your last connection.
        </p>
      )}
      <ErrorBanner error={tasks.error} onDismiss={tasks.dismissError} />
      <h1 class="day">{formatLong(tasks.today)}</h1>
      {tasks.snapshot ? <Page tab={tab} tasks={tasks} addMode={addMode} feed={deps.feed} /> : !tasks.error && <p class="quiet">Loading</p>}
    </div>
  );
}

function Gate({ deps, now, view }: { deps: Deps; now?: () => Date; view: View }) {
  const { auth } = deps;
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => auth.onChange(setSignedIn), [auth]);
  // The signed-in Shell draws its own page wrapper, which can widen.
  if (signedIn === null) return <div class="wrap"><p class="quiet">Loading</p></div>;
  if (!signedIn) return <div class="wrap"><Login auth={auth} /></div>;
  return <Shell deps={deps} now={now} view={view} />;
}

function pickDefaults(): Deps | null {
  if (isConfigured) {
    registerServiceWorker();
    const client = getClient()!;
    return {
      store: supabaseStore(client),
      auth: supabaseAuth(client),
      cache: localSnapshotCache(),
      feed: supabaseFeed(client, SUPABASE_URL!),
    };
  }
  if (new URLSearchParams(window.location.search).has('demo')) {
    return { store: memoryStore(demoSnapshot(todayIn(TIME_ZONE))), auth: demoAuth(), feed: memoryFeed() };
  }
  return null;
}

export default function App(props: { store?: Store; auth?: Auth; cache?: SnapshotCache; feed?: Feed; now?: () => Date }) {
  const [deps] = useState<Deps | null>(() =>
    props.store && props.auth ? { store: props.store, auth: props.auth, cache: props.cache, feed: props.feed } : pickDefaults(),
  );
  const [scale, setScaleState] = useState(readTextScale);
  const setScale = (next: number) => {
    setScaleState(next);
    writeTextScale(next);
  };
  const view: View = { scale, setScale };
  return (
    <div class="tasks-app" style={{ '--scale': String(scale) }}>
      {deps ? (
        <Gate deps={deps} now={props.now} view={view} />
      ) : (
        <div class="wrap">
          <p class="quiet">Tasks is not set up yet.</p>
        </div>
      )}
    </div>
  );
}
