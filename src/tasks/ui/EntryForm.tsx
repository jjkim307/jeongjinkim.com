import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { deleteThisAndLater, deleteThisOccurrence, editThisAndLater, editThisOccurrence, newId, type Change } from '../actions';
import { weekday } from '../dates';
import type { Day, Entry, Kind, Snapshot } from '../types';
import { inCalendar } from '../calendar';
import { DatePicker } from './DatePicker';
import { draftFromEntry, draftToEntry, emptyDraft, validateDraft, type Draft } from './entryDraft';

/** Whether the entry being edited would show in the calendar: its own choice, else the default for its kind. */
function calendarDefault(d: Draft): boolean {
  return inCalendar({ kind: d.kind, hard: d.kind !== 'waiting' && d.hard, time: d.kind === 'waiting' || d.time === '' ? null : d.time });
}
function calendarShown(d: Draft): boolean {
  return d.calendar ?? calendarDefault(d);
}

type Props = {
  snapshot: Snapshot;
  today: Day;
  entry?: Entry;
  occurrenceDay?: Day;
  // A new entry starts with this project and kind (the project only if it is still active).
  start?: { projectId: string | null; kind: Kind };
  // Put the cursor in the text field when the form opens.
  focusText?: boolean;
  onSubmit(c: Change): void;
  onCancel(): void;
};

const KINDS: [Kind, string][] = [['todo', 'To-do'], ['waiting', 'Waiting'], ['date', 'Date']];
const WEEKDAYS = [
  ['S', 'Sunday'], ['M', 'Monday'], ['T', 'Tuesday'], ['W', 'Wednesday'],
  ['T', 'Thursday'], ['F', 'Friday'], ['S', 'Saturday'],
];

function initialDraft(snapshot: Snapshot, today: Day, entry?: Entry, occurrenceDay?: Day, start?: Props['start']): Draft {
  if (entry) {
    const d = draftFromEntry(entry);
    return entry.repeat && occurrenceDay ? { ...d, start: occurrenceDay } : d;
  }
  const d = emptyDraft(today, start?.kind);
  const active = snapshot.projects.filter((p) => !p.archived);
  if (start?.projectId && active.some((p) => p.id === start.projectId)) return { ...d, projectId: start.projectId };
  return active.length === 1 ? { ...d, projectId: active[0].id } : d;
}

export function EntryForm(
  { snapshot, today, entry, occurrenceDay, start, focusText, onSubmit, onCancel }: Props,
): JSX.Element {
  const [draft, setDraft] = useState<Draft>(() => initialDraft(snapshot, today, entry, occurrenceDay, start));
  const textRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusText) textRef.current?.focus();
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [askScope, setAskScope] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const series = entry?.repeat ? entry : undefined;

  function setKind(kind: Kind) {
    if (kind === 'waiting') set({ kind, hard: false, repeats: false, weekdays: [], until: null, time: '' });
    else if (kind === 'date') set({ kind, end: null });
    else set({ kind });
  }

  // A choice equal to the default is stored as no choice, so the default keeps following the entry.
  function setCalendar(shown: boolean) {
    setDraft((d) => ({ ...d, calendar: shown === calendarDefault(d) ? null : shown }));
  }

  function setRepeats(repeats: boolean) {
    if (repeats && draft.weekdays.length === 0) set({ repeats, weekdays: [weekday(draft.start)] });
    else set({ repeats });
  }

  function toggleWeekday(n: number) {
    set({ weekdays: draft.weekdays.includes(n) ? draft.weekdays.filter((w) => w !== n) : [...draft.weekdays, n] });
  }

  function save(e: Event) {
    e.preventDefault();
    const msg = validateDraft(draft);
    setError(msg);
    if (msg) return;
    if (!entry) {
      onSubmit({ entries: [draftToEntry(draft, newId(), null)] });
    } else if (series && occurrenceDay) {
      setAskScope(true);
    } else {
      // A repeating entry never has a finish date.
      onSubmit({ entries: [draftToEntry(draft, entry.id, draft.repeats ? null : entry.closedOn)] });
    }
  }

  function saveScope(later: boolean) {
    const edited = draftToEntry(draft, series!.id, null);
    onSubmit(later
      ? editThisAndLater(series!, occurrenceDay!, edited, snapshot.occurrences)
      : editThisOccurrence(series!, occurrenceDay!, edited, snapshot.occurrences));
  }

  const areas = [...snapshot.areas].sort((a, b) => a.position - b.position);
  const endLabel = draft.kind === 'todo' ? 'Planned end' : 'Expected by';
  const startLabel = draft.kind === 'date' ? 'Day' : 'Start';

  return (
    <form class="ef" onSubmit={save} noValidate>
      <div class="ef-kinds" role="group" aria-label="Kind">
        {KINDS.map(([k, name]) => (
          <button key={k} type="button" class={draft.kind === k ? 'ef-kind on' : 'ef-kind'}
            aria-pressed={draft.kind === k ? 'true' : 'false'} onClick={() => setKind(k)}>
            {name}
          </button>
        ))}
      </div>

      <div class="ef-grid">
        <label class="ef-field">
          <span>Project</span>
          <select value={draft.projectId ?? ''}
            onChange={(e) => set({ projectId: (e.currentTarget as HTMLSelectElement).value || null })}>
            <option value="">Choose a project</option>
            {areas.map((a) => {
              const projects = snapshot.projects
                .filter((p) => p.areaId === a.id && (!p.archived || p.id === entry?.projectId))
                .sort((x, y) => x.position - y.position);
              if (projects.length === 0) return null;
              return (
                <optgroup key={a.id} label={a.name}>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.archived ? `${p.name} (archived)` : p.name}</option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </label>

        <label class="ef-field">
          <span>Text</span>
          <input type="text" value={draft.text} ref={textRef}
            onInput={(e) => set({ text: (e.currentTarget as HTMLInputElement).value })} />
        </label>

        <div class="ef-field">
          <span aria-hidden="true">{startLabel}</span>
          <DatePicker label={startLabel} value={draft.start} today={today}
            onChange={(d) => d && set({ start: d })} />
        </div>

        {draft.kind !== 'date' && (
          <div class="ef-field">
            <span aria-hidden="true">{endLabel}</span>
            <DatePicker label={endLabel} value={draft.end} today={today} min={draft.start} allowClear
              onChange={(d) => set({ end: d })} />
          </div>
        )}

        {draft.kind !== 'waiting' && (
          <label class="ef-field">
            <span>Time</span>
            <input type="time" value={draft.time}
              onInput={(e) => set({ time: (e.currentTarget as HTMLInputElement).value })} />
          </label>
        )}

        <div class="ef-checks">
          {draft.kind !== 'waiting' && (
            <>
              <label class="ef-check">
                <input type="checkbox" checked={draft.hard}
                  onChange={(e) => set({ hard: (e.currentTarget as HTMLInputElement).checked })} />
                Hard deadline
              </label>
              <label class="ef-check">
                <input type="checkbox" checked={draft.repeats}
                  onChange={(e) => setRepeats((e.currentTarget as HTMLInputElement).checked)} />
                Repeats weekly
              </label>
            </>
          )}
          <label class="ef-check">
            <input type="checkbox" checked={calendarShown(draft)}
              onChange={(e) => setCalendar((e.currentTarget as HTMLInputElement).checked)} />
            Show in calendar
          </label>
        </div>

        {draft.kind !== 'waiting' && draft.repeats && (
          <div class="ef-repeat ef-wide">
            <div class="ef-days" role="group" aria-label="Weekdays">
              {WEEKDAYS.map(([letter, name], i) => (
                <button key={i} type="button" class={draft.weekdays.includes(i) ? 'ef-day on' : 'ef-day'}
                  aria-label={name} aria-pressed={draft.weekdays.includes(i) ? 'true' : 'false'}
                  onClick={() => toggleWeekday(i)}>
                  {letter}
                </button>
              ))}
            </div>
            <div class="ef-field">
              <span aria-hidden="true">Until</span>
              <DatePicker label="Until" value={draft.until} today={today} min={draft.start}
                onChange={(d) => set({ until: d })} />
            </div>
          </div>
        )}

        <label class="ef-field ef-wide">
          <span>Note</span>
          <textarea rows={3} value={draft.note}
            onInput={(e) => set({ note: (e.currentTarget as HTMLTextAreaElement).value })} />
        </label>
      </div>

      {error && <p class="ef-error" role="alert">{error}</p>}

      {askScope ? (
        <div class="ef-ask">
          <span>Change which occurrences?</span>
          <button type="button" class="ef-primary" onClick={() => saveScope(false)}>This one</button>
          <button type="button" class="ef-primary" onClick={() => saveScope(true)}>This and later ones</button>
          <button type="button" onClick={() => setAskScope(false)}>Back</button>
        </div>
      ) : confirmDelete && series && occurrenceDay ? (
        <div class="ef-ask">
          <span>Delete which occurrences?</span>
          <button type="button" class="ef-danger" onClick={() => onSubmit(deleteThisOccurrence(series, occurrenceDay))}>
            This one
          </button>
          <button type="button" class="ef-danger"
            onClick={() => onSubmit(deleteThisAndLater(series, occurrenceDay, snapshot.occurrences))}>
            This and later ones
          </button>
          <button type="button" class="ef-danger" onClick={() => onSubmit({ deleteEntryIds: [series.id] })}>
            All of them
          </button>
          <button type="button" onClick={() => setConfirmDelete(false)}>Keep</button>
        </div>
      ) : confirmDelete && entry ? (
        <div class="ef-ask">
          <span>{series ? 'Delete every occurrence of this entry?' : 'Delete this entry?'}</span>
          <button type="button" class="ef-danger" onClick={() => onSubmit({ deleteEntryIds: [entry.id] })}>
            Yes, delete
          </button>
          <button type="button" onClick={() => setConfirmDelete(false)}>Keep</button>
        </div>
      ) : (
        <div class="ef-actions">
          <button type="submit" class="ef-primary">Save</button>
          <button type="button" onClick={onCancel}>Cancel</button>
          {entry && (
            <button type="button" class="ef-delete" onClick={() => setConfirmDelete(true)}>Delete</button>
          )}
        </div>
      )}
    </form>
  );
}
