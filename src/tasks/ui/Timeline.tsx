import type { JSX } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { addDays, formatShort, rangeDays, weekday } from '../dates';
import { timelineRows, type Bar, type Row } from '../timeline';
import type { Day, Entry } from '../types';
import type { Tasks } from '../useTasks';

type Props = { tasks: Tasks; onOpen(entry: Entry, occurrenceDay?: Day): void };
type Edge = 'start' | 'end';
type Drag = { key: string; entry: Entry; edge: Edge; x: number; colWidth: number; delta: number };

const SPANS: [string, number][] = [['2 weeks', 14], ['6 weeks', 42], ['Semester', 126]];
// Narrowest a day column may get before the grid scrolls sideways, at the default text size.
const MIN_COL: Record<number, number> = { 14: 24, 42: 12, 126: 6 };
const NAME_COL = 150;
const LETTERS = 'SMTWTFS';
const KIND_NAME = { todo: 'To-do', waiting: 'Waiting', date: 'Date' } as const;
const BAR_CLASS = { todo: 'do', waiting: 'wt', date: 'dt', deadline: 'dl' } as const;

const dayNum = (d: Day) => Number(d.slice(8));
const monthDay = (d: Day) => `${Number(d.slice(5, 7))}/${dayNum(d)}`;
const barKey = (b: Bar) => `${b.entryId}|${b.col}`;

// The entry after dragging one edge of its bar by deltaDays, or null when nothing should be saved.
export function dragResult(entry: Entry, edge: Edge, deltaDays: number, today: Day): Entry | null {
  if (deltaDays === 0 || entry.repeat || entry.closedOn !== null || entry.kind === 'date') return null;
  const end = entry.end ?? today;
  if (edge === 'end') {
    const next = addDays(end, deltaDays);
    return next < entry.start ? null : { ...entry, end: next };
  }
  const next = addDays(entry.start, deltaDays);
  // Without an end the start may go to any day.
  if (entry.end !== null && next > entry.end) return null;
  return { ...entry, start: next };
}

function coarsePointer(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches;
}

function barTitle(entry: Entry, bar: Bar, day: Day): string {
  let dates: string;
  if (entry.repeat) dates = formatShort(day);
  else if (entry.kind === 'date') dates = formatShort(entry.start);
  else if (entry.kind === 'waiting') dates = `${formatShort(entry.start)} – ${entry.end ? formatShort(entry.end) : 'no end set'}`;
  else dates = entry.end ? `${formatShort(entry.start)} – ${formatShort(entry.end)}` : formatShort(entry.start);
  if (entry.time) dates += ` ${entry.time}`;
  const extra = `${entry.hard ? ', hard deadline' : ''}${bar.done ? ', done' : ''}`;
  return `${entry.text}\n${KIND_NAME[entry.kind]}${extra}: ${dates}`;
}

export function Timeline({ tasks, onOpen }: Props): JSX.Element {
  const today = tasks.today;
  // The window is held as days from today, so it follows when today changes.
  const [offset, setOffset] = useState(0);
  const from = addDays(today, offset);
  const [days, setDays] = useState(14);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [touch] = useState(coarsePointer);
  // Deadline bars whose label does not fit; they show "due" instead.
  const [short, setShort] = useState<string>('');
  const [, setResized] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const justDragged = useRef(false);

  const s = tasks.snapshot;
  const rows: Row[] = s ? timelineRows(s, from, days, today) : [];

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const keys = [...grid.querySelectorAll<HTMLElement>('.b.dl')]
      .filter((el) => {
        const lab = el.querySelector<HTMLElement>('.lab');
        return lab !== null && lab.scrollWidth > el.clientWidth;
      })
      .map((el) => el.dataset.key)
      .join(' ');
    if (keys !== short) setShort(keys);
  });

  useLayoutEffect(() => {
    // Re-measure the deadline labels when the columns change width.
    const onResize = () => setResized((n) => n + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!s) return <section class="timeline" />;
  const entries = new Map(s.entries.map((e) => [e.id, e]));
  const cols = rangeDays(from, days);
  const last = cols[cols.length - 1];
  const isDefault = offset === 0 && days === 14;
  const canDrag = !touch && days !== 126;
  const shortSet = new Set(short.split(' '));

  const head = (
    <div class="tl-head">
      <h2>{isDefault ? 'Next two weeks' : `${formatShort(from)} – ${formatShort(last)}`}</h2>
      <div class="tl-ctl">
        {SPANS.map(([name, n]) => (
          <button type="button" key={name} class={n === days ? 'on' : undefined} aria-pressed={n === days}
            onClick={() => setDays(n)}>
            {name}
          </button>
        ))}
        <span class="tl-sep" />
        <button type="button" onClick={() => setOffset(offset - days / 2)}>Earlier</button>
        <button type="button" onClick={() => setOffset(0)}>Today</button>
        <button type="button" onClick={() => setOffset(offset + days / 2)}>Later</button>
      </div>
    </div>
  );

  if (rows.length === 0) {
    return (
      <section class="timeline">
        {head}
        <p class="quiet">No projects yet. Add one on the Projects tab.</p>
      </section>
    );
  }

  function headerLabel(d: Day): string {
    if (days === 14) return `${LETTERS[weekday(d)]} ${dayNum(d)}`;
    if (days === 42) return String(dayNum(d));
    return weekday(d) === 0 ? monthDay(d) : '';
  }

  function startDrag(e: PointerEvent, key: string, entry: Entry, edge: Edge) {
    e.preventDefault();
    e.stopPropagation();
    justDragged.current = false;
    const grid = gridRef.current!;
    const colWidth = (grid.getBoundingClientRect().width - NAME_COL) / days;
    const d: Drag = { key, entry, edge, x: e.clientX, colWidth, delta: 0 };
    dragRef.current = d;
    setDrag(d);
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture?.(e.pointerId);
  }

  function moveDrag(e: PointerEvent) {
    const d = dragRef.current;
    if (!d || d.colWidth <= 0) return;
    const delta = Math.round((e.clientX - d.x) / d.colWidth);
    if (delta !== d.delta) {
      dragRef.current = { ...d, delta };
      setDrag(dragRef.current);
    }
  }

  function endDrag() {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    setDrag(null);
    if (d.delta !== 0) {
      // Swallow only the click that ends this drag.
      justDragged.current = true;
      setTimeout(() => {
        justDragged.current = false;
      }, 0);
    }
    const updated = dragResult(d.entry, d.edge, d.delta, today);
    if (updated) void tasks.change({ entries: [updated] });
  }

  // A cancelled pointer discards the drag without saving.
  function cancelDrag() {
    dragRef.current = null;
    setDrag(null);
  }

  // Column and span shown for a bar, following a drag in progress.
  function placed(b: Bar): [number, number] {
    if (!drag || drag.key !== barKey(b)) return [b.col, b.span];
    let col = b.col;
    let end = b.col + b.span - 1;
    if (drag.edge === 'end') end = Math.max(col, end + drag.delta);
    else col = Math.min(end, col + drag.delta);
    col = Math.max(0, col);
    end = Math.min(days - 1, end);
    return [col, end - col + 1];
  }

  const cells: JSX.Element[] = [];
  let r = 2;
  let area: string | null = null;
  for (const row of rows) {
    if (row.area.id !== area) {
      area = row.area.id;
      cells.push(
        <div key={`area-${area}`} class="area" style={`grid-column: 1 / -1; grid-row: ${r}`}>
          <span>{row.area.name}</span>
        </div>,
      );
      r++;
    }
    const lanes = Math.max(1, row.lanes);
    const pid = row.project.id;
    cells.push(<div key={`line-${pid}`} class="line" style={`grid-column: 1 / -1; grid-row: ${r} / span ${lanes}`} />);
    cells.push(
      <div key={`name-${pid}`} class="n" title={row.project.name} style={`grid-column: 1; grid-row: ${r} / span ${lanes}`}>
        {row.project.name}
      </div>,
    );
    for (const b of row.bars) {
      const entry = entries.get(b.entryId)!;
      const key = barKey(b);
      const day = addDays(from, b.col);
      const [col, span] = placed(b);
      const ranged = b.kind === 'todo' || b.kind === 'waiting';
      const own = row.bars.filter((x) => x.entryId === b.entryId && (x.kind === 'todo' || x.kind === 'waiting'));
      const draggable = canDrag && ranged && !entry.repeat && entry.closedOn === null;
      const startHandle = draggable && own[0] === b && !b.clippedStart && day === entry.start;
      const endHandle = draggable && own[own.length - 1] === b && !b.clippedEnd
        && addDays(from, b.col + b.span - 1) === (entry.end ?? today);
      const hideText = days === 126 && b.span < 7;
      const due = b.kind === 'deadline' && b.span === 1 && shortSet.has(key);
      const cls = ['b', BAR_CLASS[b.kind], b.done && 'done', b.clippedStart && 'cs', b.clippedEnd && 'ce',
        due && 'short', drag?.key === key && 'dragging'].filter(Boolean).join(' ');
      cells.push(
        <button type="button" key={`bar-${key}`} class={cls} data-entry={b.entryId} data-key={key}
          title={barTitle(entry, b, day)} aria-label={b.label}
          style={`grid-column: ${col + 2} / span ${span}; grid-row: ${r + b.lane}`}
          onClick={() => {
            if (justDragged.current) {
              justDragged.current = false;
              return;
            }
            onOpen(entry, entry.repeat ? day : undefined);
          }}>
          {!hideText && <span class="lab">{b.label}</span>}
          {!hideText && due && <span class="due">due</span>}
          {startHandle && (
            <span class="grip gl" onPointerDown={(e) => startDrag(e, key, entry, 'start')}
              onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={cancelDrag} />
          )}
          {endHandle && (
            <span class="grip gr" onPointerDown={(e) => startDrag(e, key, entry, 'end')}
              onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={cancelDrag} />
          )}
        </button>,
      );
    }
    r += lanes;
  }

  const tints = cols.flatMap((d, i) => {
    const cls = d === today ? 'tint t' : weekday(d) === 0 || weekday(d) === 6 ? 'tint w' : null;
    return cls ? [<div key={`tint-${d}`} class={cls} style={`grid-column: ${i + 2}; grid-row: 2 / ${r}`} />] : [];
  });

  const minCol = MIN_COL[days] ?? 6;
  return (
    <section class="timeline" aria-label="Timeline">
      {head}
      <div class="tl-scroll">
        <div ref={gridRef} class={days === 126 ? 'tl semester' : 'tl'}
          style={`grid-template-columns: ${NAME_COL}px repeat(${days}, minmax(calc(${minCol}px * var(--scale, 1)), 1fr)); min-width: calc(${NAME_COL}px + ${days * minCol}px * var(--scale, 1))`}>
          <div class="corner" style="grid-column: 1; grid-row: 1" />
          {cols.map((d, i) => {
            const weekend = weekday(d) === 0 || weekday(d) === 6;
            const cls = ['h', d === today && 't', weekend && 'w', days === 126 && weekday(d) === 0 && 'wk']
              .filter(Boolean).join(' ');
            return (
              <div key={d} class={cls} title={formatShort(d)} style={`grid-column: ${i + 2}; grid-row: 1`}>
                {headerLabel(d)}
              </div>
            );
          })}
          {tints}
          {cells}
        </div>
      </div>
      <ul class="tl-legend">
        <li><span class="sw do" />To-do</li>
        <li><span class="sw wt" />Waiting</li>
        <li><span class="sw dl" />Hard deadline</li>
        <li><span class="sw dt" />Date</li>
      </ul>
    </section>
  );
}
