import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { newId } from '../actions';
import { downloadCsv } from '../exportCsv';
import type { Feed } from '../feed';
import type { Area, Day, Entry, Project } from '../types';
import type { Tasks } from '../useTasks';

const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

/** Open = a one-off entry not yet closed, or a repeating entry whose series runs through today or later. */
function isOpen(e: Entry, today: Day): boolean {
  return e.repeat ? e.repeat.until >= today : e.closedOn === null;
}

/** Rows renumbered 0..n-1 in their current order; returns only the rows whose position changed. */
function renumber<T extends { position: number }>(rows: T[]): T[] {
  return rows.flatMap((r, i) => (r.position === i ? [] : [{ ...r, position: i }]));
}

/** Swap the positions of two rows after making the sequence consecutive; returns the changed rows. */
function swap<T extends { id: string; position: number }>(ordered: T[], a: T, b: T): T[] {
  const next = ordered.map((r, i) => ({ ...r, position: i }));
  const ia = ordered.findIndex((r) => r.id === a.id);
  const ib = ordered.findIndex((r) => r.id === b.id);
  next[ia].position = ib;
  next[ib].position = ia;
  return next.filter((r, i) => r.position !== ordered[i].position);
}

/** Inline text field with Save and Cancel. Enter saves, Escape cancels; a blank name is refused. */
function NameField(props: { label: string; initial: string; onSave: (name: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(props.initial);
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const save = () => {
    const name = value.trim();
    if (!name) {
      setError(true);
      return;
    }
    props.onSave(name);
  };

  return (
    <span class="pj-edit">
      <input
        ref={input}
        type="text"
        aria-label={props.label}
        value={value}
        onInput={(e) => {
          setValue((e.target as HTMLInputElement).value);
          setError(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            save();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            props.onCancel();
          }
        }}
      />
      <button type="button" onClick={save}>
        Save
      </button>
      <button type="button" onClick={props.onCancel}>
        Cancel
      </button>
      {error && (
        <span class="pj-error" role="alert">
          Enter a name.
        </span>
      )}
    </span>
  );
}

// What is being edited inline: a rename of a category (area) or project, a new project or category,
// or the confirmation before deleting a category.
type Editing =
  | { kind: 'rename'; id: string }
  | { kind: 'add-project'; areaId: string }
  | { kind: 'add-area' }
  | { kind: 'delete-area'; id: string }
  | { kind: 'delete-project'; id: string }
  | null;

const DELETE_BLOCKED = 'Move or delete its projects before deleting.';

/** The confirmation text, naming how many entries go with the project. */
export function deleteQuestion(name: string, entries: number): string {
  if (entries === 0) return `Delete ${name}?`;
  return `Delete ${name} and its ${entries} ${entries === 1 ? 'entry' : 'entries'}? This cannot be undone.`;
}

function DeleteProjectButton({ p, onClick }: { p: Project; onClick: () => void }) {
  return (
    <button type="button" aria-label={`Delete ${p.name}`} onClick={onClick}>
      Delete
    </button>
  );
}

type FeedState = { status: 'loading' } | { status: 'none' } | { status: 'ready'; url: string } | { status: 'error' };

/** The calendar link: make it once, copy it into Apple Calendar, or replace it. */
export function CalendarLink({ feed }: { feed: Feed }) {
  const [state, setState] = useState<FeedState>({ status: 'loading' });
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    feed.get().then(
      (url) => live && setState(url ? { status: 'ready', url } : { status: 'none' }),
      () => live && setState({ status: 'error' }),
    );
    return () => {
      live = false;
    };
  }, [feed]);

  const renew = () => {
    setConfirming(false);
    setCopied(false);
    feed.renew().then(
      (url) => setState({ status: 'ready', url }),
      () => setState({ status: 'error' }),
    );
  };
  const copy = (url: string) => {
    navigator.clipboard?.writeText(url).then(() => setCopied(true), () => setCopied(false));
  };

  return (
    <section class="pj-cal" aria-labelledby="pj-cal-head">
      <h2 id="pj-cal-head">Apple Calendar</h2>
      <p class="quiet">
        Dates, hard deadlines, and to-dos with a time appear in Apple Calendar. Use "Show in calendar" on an entry to
        add or remove it.
      </p>
      {state.status === 'loading' && <p class="quiet">Loading</p>}
      {state.status === 'error' && <p class="pj-error">Could not reach the calendar link. Check your connection and reload.</p>}
      {state.status === 'none' && (
        <button type="button" class="pj-cal-make" onClick={renew}>
          Make calendar link
        </button>
      )}
      {state.status === 'ready' && (
        <>
          <p class="pj-cal-actions">
            <a href={state.url}>Subscribe in Calendar</a>
            <button type="button" onClick={() => copy(state.url)}>
              {copied ? 'Copied' : 'Copy link'}
            </button>
            {confirming ? (
              <span class="pj-confirm">
                <span>Make a new link? The old one stops working.</span>
                <button type="button" class="pj-danger" onClick={renew}>
                  Make new link
                </button>
                <button type="button" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirming(true)}>
                Make a new link
              </button>
            )}
          </p>
          <p class="quiet">Keep this link private: anyone who has it can see these entries.</p>
        </>
      )}
    </section>
  );
}

export function ProjectsPage(props: { tasks: Tasks; feed?: Feed }): JSX.Element {
  const { tasks } = props;
  const [editing, setEditing] = useState<Editing>(null);
  const [showArchived, setShowArchived] = useState(false);
  const snapshot = tasks.snapshot;
  if (!snapshot) return <div data-page="projects" />;

  const areas = [...snapshot.areas].sort(byPosition);
  const inArea = (areaId: string) => snapshot.projects.filter((p) => p.areaId === areaId).sort(byPosition);
  const openCount = new Map<string, number>();
  const entryCount = new Map<string, number>();
  for (const e of snapshot.entries) {
    entryCount.set(e.projectId, (entryCount.get(e.projectId) ?? 0) + 1);
    if (isOpen(e, tasks.today)) openCount.set(e.projectId, (openCount.get(e.projectId) ?? 0) + 1);
  }

  const done = () => setEditing(null);
  const isRenaming = (id: string) => editing?.kind === 'rename' && editing.id === id;

  const renameArea = (a: Area, name: string) => {
    done();
    if (name !== a.name) void tasks.saveAreas([{ ...a, name }]);
  };
  const renameProject = (p: Project, name: string) => {
    done();
    if (name !== p.name) void tasks.saveProjects([{ ...p, name }]);
  };
  const addProject = (areaId: string, name: string) => {
    done();
    const last = inArea(areaId).at(-1);
    void tasks.saveProjects([{ id: newId(), areaId, name, position: last ? last.position + 1 : 0, archived: false }]);
  };
  const addArea = (name: string) => {
    done();
    const last = areas.at(-1);
    void tasks.saveAreas([{ id: newId(), name, position: last ? last.position + 1 : 0 }]);
  };
  const moveArea = (a: Area, step: -1 | 1) => {
    const neighbor = areas[areas.indexOf(a) + step];
    if (neighbor) void tasks.saveAreas(swap(areas, a, neighbor));
  };
  // Swaps with the nearest active neighbor; archived projects in between keep their positions.
  const moveProject = (p: Project, step: -1 | 1) => {
    const all = inArea(p.areaId);
    const active = all.filter((x) => !x.archived);
    const neighbor = active[active.indexOf(p) + step];
    if (neighbor) void tasks.saveProjects(swap(all, p, neighbor));
  };
  const moveToArea = (p: Project, areaId: string) => {
    const last = inArea(areaId).at(-1);
    const moved = { ...p, areaId, position: last ? last.position + 1 : 0 };
    const left = renumber(inArea(p.areaId).filter((x) => x.id !== p.id));
    void tasks.saveProjects([moved, ...left]);
  };
  const setArchived = (p: Project, archived: boolean) => void tasks.saveProjects([{ ...p, archived }]);
  const deleteProject = (p: Project) => {
    done();
    void tasks.deleteProject(p.id);
  };
  const deleteArea = (a: Area) => {
    done();
    void tasks.deleteArea(a.id);
  };

  return (
    <div class="projects" data-page="projects">
      <div class="pj-top">
        <button type="button" class="pj-export" onClick={() => downloadCsv(snapshot, tasks.today)}>
          Download spreadsheet
        </button>
        <label class="pj-toggle">
          <input type="checkbox" checked={showArchived} onChange={() => setShowArchived(!showArchived)} />
          Show archived
        </label>
      </div>

      {areas.map((a, ai) => {
        const all = inArea(a.id);
        const active = all.filter((p) => !p.archived);
        const shown = showArchived ? all : active;
        const headingId = `pj-area-${a.id}`;
        const confirming = editing?.kind === 'delete-area' && editing.id === a.id;
        return (
          <section key={a.id} class="pj-area" aria-labelledby={headingId}>
            <div class="pj-head">
              {isRenaming(a.id) ? (
                <>
                  <h2 id={headingId} class="pj-hidden">
                    {a.name}
                  </h2>
                  <NameField label={`Name of ${a.name}`} initial={a.name} onSave={(n) => renameArea(a, n)} onCancel={done} />
                </>
              ) : confirming ? (
                <>
                  <h2 id={headingId}>{a.name}</h2>
                  <span class="pj-confirm">
                    <span>{`Delete ${a.name}?`}</span>
                    <button type="button" class="pj-danger" onClick={() => deleteArea(a)}>
                      Delete
                    </button>
                    <button type="button" onClick={done}>
                      Cancel
                    </button>
                  </span>
                </>
              ) : (
                <>
                  <h2 id={headingId}>{a.name}</h2>
                  <span class="pj-ctl">
                    <button type="button" aria-label={`Rename ${a.name}`} onClick={() => setEditing({ kind: 'rename', id: a.id })}>
                      Rename
                    </button>
                    <button type="button" aria-label={`Move ${a.name} up`} disabled={ai === 0} onClick={() => moveArea(a, -1)}>
                      Up
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${a.name} down`}
                      disabled={ai === areas.length - 1}
                      onClick={() => moveArea(a, 1)}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${a.name}`}
                      disabled={all.length > 0}
                      title={all.length > 0 ? DELETE_BLOCKED : undefined}
                      onClick={() => setEditing({ kind: 'delete-area', id: a.id })}
                    >
                      Delete
                    </button>
                  </span>
                </>
              )}
            </div>

            <ul>
              {shown.map((p) => {
                const count = openCount.get(p.id) ?? 0;
                const i = active.indexOf(p);
                return (
                  <li key={p.id} class={p.archived ? 'pj-row archived' : 'pj-row'}>
                    {isRenaming(p.id) ? (
                      <NameField label={`Name of ${p.name}`} initial={p.name} onSave={(n) => renameProject(p, n)} onCancel={done} />
                    ) : editing?.kind === 'delete-project' && editing.id === p.id ? (
                      <>
                        <span class="pj-name">{p.name}</span>
                        <span class="pj-confirm">
                          <span>{deleteQuestion(p.name, entryCount.get(p.id) ?? 0)}</span>
                          <button type="button" class="pj-danger" onClick={() => deleteProject(p)}>
                            Delete
                          </button>
                          <button type="button" onClick={done}>
                            Cancel
                          </button>
                        </span>
                      </>
                    ) : (
                      <>
                        <span class="pj-name">{p.name}</span>
                        {count > 0 && <span class="pj-count">{count} open</span>}
                        <span class="pj-ctl">
                          {p.archived ? (
                            <>
                              <button type="button" aria-label={`Unarchive ${p.name}`} onClick={() => setArchived(p, false)}>
                                Unarchive
                              </button>
                              <DeleteProjectButton p={p} onClick={() => setEditing({ kind: 'delete-project', id: p.id })} />
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                aria-label={`Rename ${p.name}`}
                                onClick={() => setEditing({ kind: 'rename', id: p.id })}
                              >
                                Rename
                              </button>
                              <button type="button" aria-label={`Move ${p.name} up`} disabled={i === 0} onClick={() => moveProject(p, -1)}>
                                Up
                              </button>
                              <button
                                type="button"
                                aria-label={`Move ${p.name} down`}
                                disabled={i === active.length - 1}
                                onClick={() => moveProject(p, 1)}
                              >
                                Down
                              </button>
                              {areas.length > 1 && (
                                <select
                                  aria-label={`Move ${p.name} to another category`}
                                  value=""
                                  onChange={(e) => {
                                    const to = (e.target as HTMLSelectElement).value;
                                    if (to) moveToArea(p, to);
                                  }}
                                >
                                  <option value="">Move to</option>
                                  {areas
                                    .filter((x) => x.id !== a.id)
                                    .map((x) => (
                                      <option key={x.id} value={x.id}>
                                        {x.name}
                                      </option>
                                    ))}
                                </select>
                              )}
                              <button type="button" aria-label={`Archive ${p.name}`} onClick={() => setArchived(p, true)}>
                                Archive
                              </button>
                              <DeleteProjectButton p={p} onClick={() => setEditing({ kind: 'delete-project', id: p.id })} />
                            </>
                          )}
                        </span>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>

            <div class="pj-add">
              {editing?.kind === 'add-project' && editing.areaId === a.id ? (
                <NameField label="New project name" initial="" onSave={(n) => addProject(a.id, n)} onCancel={done} />
              ) : (
                <button
                  type="button"
                  class="pj-text"
                  aria-label={`Add project to ${a.name}`}
                  onClick={() => setEditing({ kind: 'add-project', areaId: a.id })}
                >
                  Add project
                </button>
              )}
            </div>
          </section>
        );
      })}

      <div class="pj-add pj-add-area">
        {editing?.kind === 'add-area' ? (
          <NameField label="New category name" initial="" onSave={addArea} onCancel={done} />
        ) : (
          <button type="button" onClick={() => setEditing({ kind: 'add-area' })}>
            Add category
          </button>
        )}
      </div>

      {props.feed && <CalendarLink feed={props.feed} />}
    </div>
  );
}
