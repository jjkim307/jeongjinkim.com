import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatePicker } from './DatePicker';

const TODAY = '2026-12-15';

afterEach(() => {
  cleanup();
});

function setup(props: Partial<Parameters<typeof DatePicker>[0]> = {}) {
  const onChange = vi.fn();
  const utils = render(
    <DatePicker value="2026-12-16" onChange={onChange} label="Start" today={TODAY} {...props} />,
  );
  return { onChange, ...utils };
}

function open() {
  fireEvent.click(screen.getByRole('button', { name: /^Start:/ }));
}

describe('DatePicker', () => {
  it('shows the value as a short date and names the button with the label', () => {
    setup();
    const trigger = screen.getByRole('button', { name: 'Start: Wed 12/16' });
    expect(trigger.textContent).toBe('Wed 12/16');
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows "No date" when the value is null', () => {
    setup({ value: null, label: 'Planned end' });
    expect(screen.getByRole('button', { name: 'Planned end: No date' }).textContent).toBe('No date');
  });

  it('opens on click and shows the month of the value', () => {
    setup();
    expect(screen.queryByRole('dialog')).toBeNull();
    open();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('December 2026')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Start:/ }).getAttribute('aria-expanded')).toBe('true');
  });

  it('opens on the month of today when the value is null', () => {
    setup({ value: null, today: '2027-03-04' });
    open();
    expect(screen.getByText('March 2027')).toBeTruthy();
  });

  it('shows the weekday header row S M T W T F S', () => {
    setup();
    open();
    const heads = Array.from(screen.getByRole('dialog').querySelectorAll('.dp-head abbr'));
    expect(heads.map((h) => h.textContent).join(' ')).toBe('S M T W T F S');
    expect(heads.map((h) => h.getAttribute('title'))).toEqual([
      'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
    ]);
  });

  it('marks today and the selected day', () => {
    setup();
    open();
    const today = screen.getByRole('button', { name: 'Tuesday, December 15' });
    const selected = screen.getByRole('button', { name: 'Wednesday, December 16' });
    expect(today.classList.contains('today')).toBe(true);
    expect(selected.classList.contains('sel')).toBe(true);
    expect(selected.getAttribute('aria-pressed')).toBe('true');
  });

  it('starts open with defaultOpen and reports a close without a choice', () => {
    const onClose = vi.fn();
    const { onChange } = setup({ defaultOpen: true, onClose });
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not report a close when a day is chosen', () => {
    const onClose = vi.fn();
    setup({ defaultOpen: true, onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Friday, December 18' }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('selects a day and closes', () => {
    const { onChange } = setup();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Friday, December 18' }));
    expect(onChange).toHaveBeenCalledWith('2026-12-18');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves to the next and previous month', () => {
    setup();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('January 2027')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Friday, January 1' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('November 2026')).toBeTruthy();
  });

  it('disables days before min', () => {
    const { onChange } = setup({ min: '2026-12-10' });
    open();
    const before = screen.getByRole('button', { name: 'Wednesday, December 9' }) as HTMLButtonElement;
    expect(before.disabled).toBe(true);
    fireEvent.click(before);
    expect(onChange).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Thursday, December 10' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('closes on Escape without a change', () => {
    const { onChange } = setup();
    open();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes on a click outside without a change', () => {
    const { onChange } = setup();
    open();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows Clear only when allowClear, and Clear calls onChange(null)', () => {
    setup();
    open();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
    cleanup();
    const { onChange } = setup({ allowClear: true });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onChange).toHaveBeenCalledWith(null);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Today selects today, and is disabled when today is before min', () => {
    const { onChange } = setup({ value: null });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(onChange).toHaveBeenCalledWith(TODAY);
    cleanup();
    setup({ min: '2026-12-20' });
    open();
    expect((screen.getByRole('button', { name: 'Today' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('removes its listeners when unmounted while open', () => {
    const { onChange, unmount } = setup();
    open();
    const removeSpy = vi.spyOn(document, 'removeEventListener');
    expect(() => unmount()).not.toThrow();
    const removed = removeSpy.mock.calls.map((c) => c[0]);
    expect(removed).toContain('mousedown');
    expect(removed).toContain('keydown');
    removeSpy.mockRestore();
    fireEvent.mouseDown(document.body);
    fireEvent.click(document.body);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onChange).not.toHaveBeenCalled();
  });
});
