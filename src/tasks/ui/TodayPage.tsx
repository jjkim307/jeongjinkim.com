import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { closeWaiting, extendWaiting, followUp, tick, untick } from '../actions';
import { addDays, formatShort } from '../dates';
import { datesToday, hardDeadlines, todosToday, waitingNow, type HardItem, type TodoItem, type WaitingItem } from '../today';
import type { Day, Entry, Kind } from '../types';
import type { Tasks } from '../useTasks';
import { DatePicker } from './DatePicker';
import { EntryForm } from './EntryForm';
import type { AddMode } from './prefs';
import { Timeline } from './Timeline';

// The one form panel open at a time: a new entry, or an existing one (with its occurrence day if repeating).
type Panel = { key: string; entry?: Entry; occurrenceDay?: Day } | null;
// The one inline waiting action open at a time.
type Pending = { id: string; kind: 'follow' | 'extend'; text: string } | null;
// The side panel's add form: bumping n opens a fresh form that starts with the last project and kind.
type AddSeed = { n: number; projectId: string | null; kind: Kind };

const WIDE = '(min-width: 1000px)';

function wideQuery(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(WIDE) : null;
}

/** True while the window is at least 1000 px wide; false where matchMedia is missing. */
export function useWide(): boolean {
  const [wide, setWide] = useState(() => wideQuery()?.matches ?? false);
  useEffect(() => {
    const mq = wideQuery();
    if (!mq) return;
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return wide;
}

function hardLabel(daysLeft: number): string {
  if (daysLeft === 0) return 'Today';
  if (daysLeft === 1) return 'Tomorrow';
  if (daysLeft > 1) return `${daysLeft} days`;
  if (daysLeft === -1) return '1 day overdue';
  return `${-daysLeft} days overdue`;
}

// Without addMode (as when rendered on its own) the page keeps the Add button.
export function TodayPage({ tasks, addMode = 'button' }: { tasks: Tasks; addMode?: AddMode }): JSX.Element {
  const [panel, setPanel] = useState<Panel>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [seed, setSeed] = useState<AddSeed>({ n: 0, projectId: null, kind: 'todo' });
  // An add is being saved; a second Save meanwhile would add the task twice.
  const adding = useRef(false);
  const wide = useWide();
  const side = addMode === 'panel' && wide;
  const followRef = useRef<HTMLInputElement>(null);
  // Put the cursor in the Follow up text field when it opens.
  useEffect(() => {
    if (pending?.kind === 'follow') followRef.current?.focus();
  }, [pending?.id, pending?.kind]);
  const s = tasks.snapshot;
  if (!s) return <div data-page="today" />;
  const today = tasks.today;

  const hard = hardDeadlines(s, today);
  const todos = todosToday(s, today);
  const dates = datesToday(s, today);
  const waiting = waitingNow(s, today);

  const toggle = (entry: Entry, done: boolean) =>
    void tasks.change(done ? untick(entry, s.occurrences, today) : tick(entry, s.occurrences, today));

  const edit = (entry: Entry, occurrenceDay?: Day | null) =>
    setPanel({ key: `${entry.id}|${occurrenceDay ?? ''}`, entry, occurrenceDay: occurrenceDay ?? undefined });

  const checkbox = (entry: Entry, done: boolean) => (
    <input type="checkbox" class="box" checked={done}
      aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${entry.text}`}
      onChange={() => toggle(entry, done)} />
  );

  const text = (entry: Entry, occurrenceDay?: Day | null) => (
    <button type="button" class="text" aria-label={`Edit: ${entry.text}`} onClick={() => edit(entry, occurrenceDay)}>
      {entry.text}
    </button>
  );

  function hardLine(h: HardItem) {
    // A repeating deadline whose next day is still ahead has nothing to tick yet.
    const tickable = !h.entry.repeat || h.due <= today;
    return (
      <li key={h.entry.id}>
        {tickable ? checkbox(h.entry, false) : <span class="box-gap" />}
        <span class="hard-when">{hardLabel(h.daysLeft)}</span>
        {text(h.entry, h.entry.repeat ? h.due : null)}
        <span class="p meta"><span>{h.project.name}</span><span class="md">{formatShort(h.due)}</span></span>
      </li>
    );
  }

  function todoLine(t: TodoItem, isDate: boolean) {
    const box = !isDate || t.entry.hard;
    return (
      <li key={`${t.entry.id}|${t.occurrenceDay ?? ''}`} class={t.done ? 'todo done' : 'todo'}>
        {box ? checkbox(t.entry, t.done) : <span class="box-gap" />}
        <div class="todo-body">
          <div>
            {t.entry.time && <span class="time">{t.entry.time}</span>}
            {text(t.entry, t.occurrenceDay)}
            {t.missed > 0 && <span class="missed">{`${t.missed} missed`}</span>}
          </div>
          <div class="p">{t.project.name}</div>
        </div>
      </li>
    );
  }

  function waitingLine(w: WaitingItem) {
    const open = pending?.id === w.entry.id ? pending : null;
    const until = w.entry.end ? `until ${formatShort(w.entry.end)}` : 'no end set';
    return (
      <li key={w.entry.id} class={w.due ? 'wait due' : 'wait'}>
        <div class="wait-main">
          {text(w.entry)}
          <span class="p meta"><span>{w.project.name}</span><span class="md">{until}</span></span>
        </div>
        {w.due && !open && (
          <div class="wait-actions">
            <button type="button"
              onClick={() => setPending({ id: w.entry.id, kind: 'follow', text: `Follow up: ${w.entry.text}` })}>
              Follow up
            </button>
            <button type="button" onClick={() => setPending({ id: w.entry.id, kind: 'extend', text: '' })}>
              Extend
            </button>
            <button type="button" onClick={() => void tasks.change(closeWaiting(w.entry, today))}>
              Close
            </button>
          </div>
        )}
        {open?.kind === 'follow' && (
          <form class="wait-actions" onSubmit={(e) => {
            e.preventDefault();
            const todo = open.text.trim();
            if (!todo) return;
            setPending(null);
            void tasks.change(followUp(w.entry, today, todo));
          }}>
            <input type="text" aria-label="To-do text" value={open.text} ref={followRef}
              onInput={(e) => setPending({ ...open, text: (e.currentTarget as HTMLInputElement).value })} />
            <button type="submit">Add to-do</button>
            <button type="button" onClick={() => setPending(null)}>Cancel</button>
          </form>
        )}
        {open?.kind === 'extend' && (
          <div class="wait-actions">
            <DatePicker label="Extend to" value={null} today={today} min={addDays(today, 1)} defaultOpen
              onClose={() => setPending(null)}
              onChange={(d) => {
                if (!d) return;
                setPending(null);
                void tasks.change(extendWaiting(w.entry, d));
              }} />
            <button type="button" onClick={() => setPending(null)}>Cancel</button>
          </div>
        )}
      </li>
    );
  }

  // Side panel: the add form, or the entry being edited until Save or Cancel. The add form stays
  // mounted (hidden) while an entry is edited, so what was typed in it is still there afterwards.
  function sidePanel() {
    const editing = panel?.entry ? panel : null;
    return (
      <aside class="side" aria-labelledby="side-head">
        <h2 id="side-head">{editing ? 'Edit task' : 'Add a task'}</h2>
        {editing && (
          <EntryForm key={editing.key} snapshot={s!} today={today} entry={editing.entry}
            occurrenceDay={editing.occurrenceDay}
            onSubmit={(c) => {
              setPanel(null);
              void tasks.change(c);
            }}
            onCancel={() => setPanel(null)} />
        )}
        <div hidden={!!editing}>
          <EntryForm key={`new-${seed.n}`} snapshot={s!} today={today} focusText={seed.n > 0}
            start={{ projectId: seed.projectId, kind: seed.kind }}
            onSubmit={async (c) => {
              if (adding.current) return;
              adding.current = true;
              const ok = await tasks.change(c);
              adding.current = false;
              // Start a fresh form only once the task is saved; on failure the typed text stays.
              if (!ok) return;
              const added = c.entries?.[0];
              setSeed((prev) => ({
                n: prev.n + 1, projectId: added?.projectId ?? null, kind: added?.kind ?? 'todo',
              }));
            }}
            onCancel={() => setSeed((prev) => ({ ...prev, n: prev.n + 1 }))} />
        </div>
      </aside>
    );
  }

  const main = (
    <>
      {!side && (
        <div class="today-add">
          <button type="button" class="add" onClick={() => setPanel({ key: 'new' })}>Add</button>
        </div>
      )}
      {!side && panel && (
        <div class="panel">
          <EntryForm key={panel.key} snapshot={s} today={today} entry={panel.entry} occurrenceDay={panel.occurrenceDay}
            onSubmit={(c) => {
              setPanel(null);
              void tasks.change(c);
            }}
            onCancel={() => setPanel(null)} />
        </div>
      )}

      {hard.length > 0 && (
        <section class="hard" aria-labelledby="today-hard">
          <h2 id="today-hard">Hard deadlines, next 14 days</h2>
          <ul>{hard.map(hardLine)}</ul>
        </section>
      )}

      <div class="two">
        <section aria-labelledby="today-todo">
          <h2 id="today-todo">To do today</h2>
          {dates.length > 0 && <ul class="dates">{dates.map((d) => todoLine(d, true))}</ul>}
          {todos.length > 0 ? (
            <ul>{todos.map((t) => todoLine(t, false))}</ul>
          ) : (
            <p class="quiet">Nothing to do today.</p>
          )}
        </section>
        <section aria-labelledby="today-wait">
          <h2 id="today-wait">Waiting on others</h2>
          {waiting.length > 0 ? (
            <ul>{waiting.map(waitingLine)}</ul>
          ) : (
            <p class="quiet">Nothing waiting on others.</p>
          )}
        </section>
      </div>

      <Timeline tasks={tasks} onOpen={(entry, day) => edit(entry, day)} />
    </>
  );

  if (!side) {
    return (
      <div data-page="today" class="today">
        {main}
      </div>
    );
  }
  return (
    <div data-page="today" class="today today-side">
      <div class="today-main">{main}</div>
      {sidePanel()}
    </div>
  );
}
