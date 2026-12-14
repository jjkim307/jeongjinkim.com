import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatLong, formatShort, monthGrid } from '../dates';
import type { Day } from '../types';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const HEAD = [
  ['S', 'Sunday'], ['M', 'Monday'], ['T', 'Tuesday'], ['W', 'Wednesday'],
  ['T', 'Thursday'], ['F', 'Friday'], ['S', 'Saturday'],
];

type Props = {
  value: Day | null;
  onChange(day: Day | null): void;
  label: string;
  min?: Day;
  allowClear?: boolean;
  today: Day;
  defaultOpen?: boolean; // start with the calendar open
  onClose?(): void; // the calendar closed without a day chosen
};

function yearMonth(day: Day): [number, number] {
  const [y, m] = day.split('-').map(Number);
  return [y, m];
}

export function DatePicker({ value, onChange, label, min, allowClear, today, defaultOpen, onClose }: Props): JSX.Element {
  const [open, setOpen] = useState(defaultOpen ?? false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Close without choosing a day.
  function dismiss() {
    setOpen(false);
    onCloseRef.current?.();
  }
  const [[year, month], setView] = useState<[number, number]>(() => yearMonth(value ?? today));
  const wrapRef = useRef<HTMLDivElement>(null);

  // Listeners exist only while the pop-up is open; the cleanup runs on close and on unmount.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) dismiss();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const shown = value ? formatShort(value) : 'No date';

  function toggle() {
    if (open) return dismiss();
    setView(yearMonth(value ?? today));
    setOpen(true);
  }

  function pick(day: Day | null) {
    onChange(day);
    setOpen(false);
  }

  function step(delta: number) {
    const idx = year * 12 + (month - 1) + delta;
    setView([Math.floor(idx / 12), (idx % 12) + 1]);
  }

  const isBeforeMin = (day: Day) => min !== undefined && day < min;

  return (
    <div class="dp" ref={wrapRef}>
      <button
        type="button"
        class="dp-trigger"
        aria-label={`${label}: ${shown}`}
        aria-haspopup="dialog"
        aria-expanded={open ? 'true' : 'false'}
        onClick={toggle}
      >
        {shown}
      </button>
      {open && (
        <div class="dp-pop" role="dialog" aria-label={label}>
          <div class="dp-nav">
            <button type="button" class="dp-step" aria-label="Previous month" onClick={() => step(-1)}>
              &lsaquo;
            </button>
            <span class="dp-month">{`${MONTHS[month - 1]} ${year}`}</span>
            <button type="button" class="dp-step" aria-label="Next month" onClick={() => step(1)}>
              &rsaquo;
            </button>
          </div>
          <div class="dp-grid dp-head">
            {HEAD.map(([letter, name], i) => (
              <abbr key={i} title={name} aria-label={name}>
                {letter}
              </abbr>
            ))}
          </div>
          {monthGrid(year, month).map((week, w) => (
            <div class="dp-grid" key={w}>
              {week.map((day, i) =>
                day === null ? (
                  <span key={i} class="dp-blank" />
                ) : (
                  <button
                    key={day}
                    type="button"
                    class={['dp-day', day === today && 'today', day === value && 'sel'].filter(Boolean).join(' ')}
                    aria-label={formatLong(day)}
                    aria-pressed={day === value ? 'true' : 'false'}
                    disabled={isBeforeMin(day)}
                    onClick={() => {
                      if (!isBeforeMin(day)) pick(day);
                    }}
                  >
                    {Number(day.slice(8))}
                  </button>
                ),
              )}
            </div>
          ))}
          <div class="dp-foot">
            <button type="button" class="dp-text" disabled={isBeforeMin(today)}
              onClick={() => {
                if (!isBeforeMin(today)) pick(today);
              }}
            >
              Today
            </button>
            {allowClear && (
              <button type="button" class="dp-text" onClick={() => pick(null)}>
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
