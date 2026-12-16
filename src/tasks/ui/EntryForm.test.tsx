import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Change } from '../actions';
import { sampleSnapshot, seriesSnapshot } from '../fixtures';
import type { Entry } from '../types';
import { EntryForm } from './EntryForm';
import { draftFromEntry, draftToEntry, emptyDraft, validateDraft, type Draft } from './entryDraft';

const TODAY = '2026-12-13';

afterEach(() => {
  cleanup();
});

function valid(over: Partial<Draft> = {}): Draft {
  return { ...emptyDraft(TODAY), projectId: 'p1', text: 'Draft section 2', ...over };
}

describe('emptyDraft and draftFromEntry', () => {
  it('starts today with everything empty', () => {
    expect(emptyDraft(TODAY)).toEqual({
      kind: 'todo', projectId: null, text: '', note: '', start: TODAY, end: null,
      time: '', hard: false, repeats: false, weekdays: [], until: null, calendar: null,
    });
    expect(emptyDraft(TODAY, 'date').kind).toBe('date');
  });

  it('reads an entry back into a draft', () => {
    const e: Entry = {
      id: 'x', projectId: 'p1', kind: 'date', text: 'Seminar', note: null, start: '2026-12-06',
      end: null, time: '15:00', hard: true, closedOn: null, repeat: { weekdays: [0], until: '2027-01-31' },
    };
    expect(draftFromEntry(e)).toEqual({
      kind: 'date', projectId: 'p1', text: 'Seminar', note: '', start: '2026-12-06', end: null,
      time: '15:00', hard: true, repeats: true, weekdays: [0], until: '2027-01-31', calendar: null,
    });
  });
});

describe('validateDraft', () => {
  it('returns null for a valid draft', () => {
    expect(validateDraft(valid())).toBeNull();
    expect(validateDraft(valid({ end: '2026-12-20', time: '09:30', repeats: true, weekdays: [1], until: '2027-01-31' }))).toBeNull();
  });

  it('asks for a project first', () => {
    expect(validateDraft(valid({ projectId: null, text: '' }))).toBe('Pick a project.');
  });

  it('asks for text', () => {
    expect(validateDraft(valid({ text: '   ', end: '2026-12-01' }))).toBe('Enter some text.');
  });

  it('rejects an end date before the start date', () => {
    expect(validateDraft(valid({ end: '2026-12-12', time: 'xx' }))).toBe('The end date is before the start date.');
  });

  it('passes on the repeat messages', () => {
    expect(validateDraft(valid({ repeats: true, weekdays: [], until: '2027-01-31' }))).toBe('Pick at least one weekday.');
    expect(validateDraft(valid({ repeats: true, weekdays: [1], until: '2026-12-01' }))).toBe(
      'The repeat end date is before the start date.',
    );
  });

  it('asks for a repeat end date before checking the repeat', () => {
    expect(validateDraft(valid({ repeats: true, weekdays: [], until: null }))).toBe('Pick an end date for the repeat.');
  });

  it('checks the time last', () => {
    expect(validateDraft(valid({ time: '9:30' }))).toBe('Enter the time as HH:MM.');
    expect(validateDraft(valid({ time: '24:00' }))).toBe('Enter the time as HH:MM.');
    expect(validateDraft(valid({ time: '12:60' }))).toBe('Enter the time as HH:MM.');
    expect(validateDraft(valid({ time: '23:59' }))).toBeNull();
    expect(validateDraft(valid({ time: '00:00' }))).toBeNull();
  });
});

describe('draftToEntry', () => {
  it('maps empty fields to null and keeps hard', () => {
    const e = draftToEntry(valid({ hard: true, end: '2026-12-20' }), 'id1', null);
    expect(e).toEqual({
      id: 'id1', projectId: 'p1', kind: 'todo', text: 'Draft section 2', note: null, start: TODAY,
      end: '2026-12-20', time: null, hard: true, closedOn: null, repeat: null,
    });
  });

  it('keeps note, time, closedOn, and the repeat when set', () => {
    const e = draftToEntry(
      valid({ note: 'See the outline', time: '09:30', repeats: true, weekdays: [3, 1], until: '2027-01-31' }),
      'id2',
      '2026-12-12',
    );
    expect(e.note).toBe('See the outline');
    expect(e.time).toBe('09:30');
    expect(e.closedOn).toBe('2026-12-12');
    expect(e.repeat).toEqual({ weekdays: [1, 3], until: '2027-01-31' });
  });

  it('drops the repeat when repeats is false', () => {
    expect(draftToEntry(valid({ weekdays: [1], until: '2027-01-31' }), 'id', null).repeat).toBeNull();
  });

  it('sets end to null for a date', () => {
    expect(draftToEntry(valid({ kind: 'date', end: '2026-12-20' }), 'id', null).end).toBeNull();
  });

  it('forces hard off and no repeat for waiting', () => {
    const e = draftToEntry(
      valid({ kind: 'waiting', hard: true, time: '10:00', repeats: true, weekdays: [1], until: '2027-01-31' }),
      'id',
      null,
    );
    expect(e.hard).toBe(false);
    expect(e.repeat).toBeNull();
    expect(e.time).toBeNull();
  });
});

function renderForm(props: Partial<Parameters<typeof EntryForm>[0]> = {}) {
  const onSubmit = vi.fn<(c: Change) => void>();
  const onCancel = vi.fn();
  render(
    <EntryForm snapshot={sampleSnapshot()} today={TODAY} onSubmit={onSubmit} onCancel={onCancel} {...props} />,
  );
  return { onSubmit, onCancel };
}

describe('EntryForm', () => {
  it('shows the message and does not submit an invalid form', () => {
    const { onSubmit } = renderForm();
    fireEvent.input(screen.getByLabelText('Text'), { target: { value: 'Draft section 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert').textContent).toBe('Pick a project.');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits a valid new to-do as one entry', () => {
    const { onSubmit } = renderForm();
    fireEvent.change(screen.getByLabelText('Project'), { target: { value: 'p2' } });
    fireEvent.input(screen.getByLabelText('Text'), { target: { value: 'Grade quizzes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const change = onSubmit.mock.calls[0][0];
    expect(change.entries).toHaveLength(1);
    expect(change.entries![0]).toMatchObject({
      projectId: 'p2', kind: 'todo', text: 'Grade quizzes', start: TODAY, end: null,
      time: null, hard: false, closedOn: null, repeat: null, note: null,
    });
    expect(typeof change.entries![0].id).toBe('string');
  });

  it('ticks Show in calendar by default only for hard or timed entries, and saves an override', () => {
    const { onSubmit } = renderForm();
    const box = screen.getByLabelText('Show in calendar') as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(screen.getByLabelText('Hard deadline'));
    expect(box.checked).toBe(true);
    fireEvent.click(screen.getByLabelText('Hard deadline'));
    fireEvent.click(box);
    expect(box.checked).toBe(true);
    fireEvent.change(screen.getByLabelText('Project'), { target: { value: 'p2' } });
    fireEvent.input(screen.getByLabelText('Text'), { target: { value: 'Grade quizzes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit.mock.calls[0][0].entries![0].calendar).toBe(true);
  });

  it('saves no override when the box is left at its default', () => {
    const { onSubmit } = renderForm();
    fireEvent.change(screen.getByLabelText('Project'), { target: { value: 'p2' } });
    fireEvent.input(screen.getByLabelText('Text'), { target: { value: 'Grade quizzes' } });
    fireEvent.click(screen.getByLabelText('Show in calendar'));
    fireEvent.click(screen.getByLabelText('Show in calendar'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect('calendar' in onSubmit.mock.calls[0][0].entries![0]).toBe(false);
  });

  it('lists projects by area and leaves archived ones out', () => {
    renderForm();
    const select = screen.getByLabelText('Project') as HTMLSelectElement;
    const groups = Array.from(select.querySelectorAll('optgroup')).map((g) => g.label);
    expect(groups).toEqual(['Research', 'Teaching']);
    const names = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);
    expect(names).toContain('Paper A');
    expect(names).not.toContain('Paper Z');
  });

  it('never says "area" in its text or labels', () => {
    const { container } = render(
      <EntryForm snapshot={sampleSnapshot()} today={TODAY} onSubmit={() => {}} onCancel={() => {}} />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Repeats weekly' }));
    const labels = [...container.querySelectorAll('[aria-label], [title]')]
      .map((el) => `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('title') ?? ''}`);
    expect([container.textContent, ...labels].join(' ')).not.toMatch(/area/i);
  });

  it('shows the archived project of an entry being edited', () => {
    const snap = sampleSnapshot();
    const entry = snap.entries.find((e) => e.id === 'inArchived')!;
    const { onSubmit } = renderForm({ snapshot: snap, entry });
    const select = screen.getByLabelText('Project') as HTMLSelectElement;
    expect(select.value).toBe('p3');
    expect(select.selectedOptions[0].textContent).toBe('Paper Z (archived)');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledWith({ entries: [entry] });
  });

  it('preselects the only active project', () => {
    const snap = sampleSnapshot();
    snap.projects = snap.projects.filter((p) => p.id !== 'p2');
    const { onSubmit } = renderForm({ snapshot: snap });
    fireEvent.input(screen.getByLabelText('Text'), { target: { value: 'Read reviews' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit.mock.calls[0][0].entries![0].projectId).toBe('p1');
  });

  it('switching to Waiting hides hard, repeat, and time; Date hides the end', () => {
    renderForm();
    expect(screen.getByLabelText('Hard deadline')).toBeTruthy();
    expect(screen.getByLabelText(/^Planned end/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Waiting' }));
    expect(screen.queryByLabelText('Hard deadline')).toBeNull();
    expect(screen.queryByLabelText('Repeats weekly')).toBeNull();
    expect(screen.queryByLabelText('Time')).toBeNull();
    expect(screen.getByLabelText(/^Expected by/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Date' }));
    expect(screen.queryByLabelText(/^Expected by/)).toBeNull();
    expect(screen.getByLabelText('Time')).toBeTruthy();
  });

  it('edits a non-repeating entry under the same id and keeps closedOn', () => {
    const snap = sampleSnapshot();
    const entry = snap.entries.find((e) => e.id === 'doneToday')!;
    const { onSubmit } = renderForm({ snapshot: snap, entry });
    fireEvent.input(screen.getByLabelText('Text'), { target: { value: 'Renamed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit.mock.calls[0][0]).toEqual({ entries: [{ ...entry, text: 'Renamed' }] });
  });

  it('deletes after an inline confirm', () => {
    const snap = sampleSnapshot();
    const entry = snap.entries.find((e) => e.id === 'carry')!;
    const { onSubmit } = renderForm({ snapshot: snap, entry });
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText('Delete this entry?')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(onSubmit).toHaveBeenCalledWith({ deleteEntryIds: ['carry'] });
  });

  it('warns that deleting a repeating entry opened without a day removes every occurrence', () => {
    const snap = seriesSnapshot();
    const { onSubmit } = renderForm({ snapshot: snap, today: '2026-12-16', entry: snap.entries[0] });
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText('Delete every occurrence of this entry?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(onSubmit).toHaveBeenCalledWith({ deleteEntryIds: ['series2'] });
  });

  it('deleting one day of a repeating entry offers this one, this and later, or all', () => {
    const snap = seriesSnapshot();
    const series = snap.entries[0];
    const open = () => {
      cleanup();
      const r = renderForm({ snapshot: snap, today: '2026-12-16', entry: series, occurrenceDay: '2026-12-15' });
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      expect(screen.getByText('Delete which occurrences?')).toBeTruthy();
      return r.onSubmit;
    };
    let onSubmit = open();
    fireEvent.click(screen.getByRole('button', { name: 'This one' }));
    expect(onSubmit).toHaveBeenCalledWith({ occurrences: [{ entryId: 'series2', day: '2026-12-15', status: 'replaced' }] });
    onSubmit = open();
    fireEvent.click(screen.getByRole('button', { name: 'This and later ones' }));
    expect(onSubmit).toHaveBeenCalledWith({ entries: [{ ...series, repeat: { weekdays: [2], until: '2026-12-14' } }] });
    onSubmit = open();
    fireEvent.click(screen.getByRole('button', { name: 'All of them' }));
    expect(onSubmit).toHaveBeenCalledWith({ deleteEntryIds: ['series2'] });
    onSubmit = open();
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('"This and later ones" splits the series into two entries', () => {
    const snap = seriesSnapshot();
    const series = snap.entries[0];
    const { onSubmit } = renderForm({ snapshot: snap, today: '2026-12-16', entry: series, occurrenceDay: '2026-12-15' });
    fireEvent.input(screen.getByLabelText('Text'), { target: { value: 'New text' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'This and later ones' }));
    const change = onSubmit.mock.calls[0][0];
    expect(change.entries).toHaveLength(2);
    expect(change.entries![0]).toEqual({ ...series, repeat: { weekdays: [2], until: '2026-12-14' } });
    expect(change.entries![1]).toMatchObject({ text: 'New text', start: '2026-12-15', repeat: { weekdays: [2], until: '2027-01-31' } });
    expect(change.entries![1].id).not.toBe(series.id);
  });

  it('"This one" replaces the occurrence with a one-off entry on that day', () => {
    const snap = seriesSnapshot();
    const series = snap.entries[0];
    const { onSubmit } = renderForm({ snapshot: snap, today: '2026-12-16', entry: series, occurrenceDay: '2026-12-15' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'This one' }));
    const change = onSubmit.mock.calls[0][0];
    expect(change.occurrences).toEqual([{ entryId: series.id, day: '2026-12-15', status: 'replaced' }]);
    expect(change.entries).toHaveLength(1);
    expect(change.entries![0]).toMatchObject({ start: '2026-12-15', repeat: null, closedOn: null });
  });

  it('"This one" on a day already done keeps the one-off entry done on that day', () => {
    const snap = seriesSnapshot();
    const series = snap.entries[0];
    const { onSubmit } = renderForm({ snapshot: snap, today: '2026-12-16', entry: series, occurrenceDay: '2026-12-01' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'This one' }));
    expect(onSubmit.mock.calls[0][0].entries![0]).toMatchObject({ start: '2026-12-01', closedOn: '2026-12-01' });
  });

  it('saves a repeating entry with no finish date', () => {
    const snap = seriesSnapshot();
    const series = { ...snap.entries[0], closedOn: '2026-12-10' };
    const { onSubmit } = renderForm({ snapshot: snap, today: '2026-12-16', entry: series });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledWith({ entries: [{ ...series, closedOn: null }] });
  });

  it('turning on Repeats weekly preselects the start date weekday when none is chosen', () => {
    renderForm();
    fireEvent.click(screen.getByLabelText('Repeats weekly'));
    // 2026-12-13 is a Sunday.
    expect(screen.getByRole('button', { name: 'Sunday' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Monday' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Sunday' }));
    fireEvent.click(screen.getByRole('button', { name: 'Wednesday' }));
    fireEvent.click(screen.getByLabelText('Repeats weekly'));
    fireEvent.click(screen.getByLabelText('Repeats weekly'));
    expect(screen.getByRole('button', { name: 'Sunday' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'Wednesday' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('saves the whole series when no occurrence day is given', () => {
    const snap = seriesSnapshot();
    const series = snap.entries[0];
    const { onSubmit } = renderForm({ snapshot: snap, today: '2026-12-16', entry: series });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledWith({ entries: [series] });
  });

  it('calls onCancel', () => {
    const { onCancel } = renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
