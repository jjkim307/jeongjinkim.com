import type { Day, Kind, Snapshot } from './types';

// One spreadsheet of everything: one row per entry, with its category and
// project. A project with no entries, or a category with no projects, still
// gets a row so nothing is lost.

const HEADER = [
  'Category',
  'Project',
  'Archived',
  'Kind',
  'Text',
  'Note',
  'Start',
  'End',
  'Time',
  'Hard',
  'Closed on',
  'Repeats on',
  'Repeat until',
  'Done days',
  'Missed days',
  'Skipped days',
  'Calendar',
];

const KIND: Record<Kind, string> = { todo: 'To-do', waiting: 'Waiting', date: 'Date' };
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Quotes a cell when it holds a comma, quote, or line break. */
function cell(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

export function toCsv(s: Snapshot): string {
  const rows: string[][] = [HEADER];
  for (const area of [...s.areas].sort(byPosition)) {
    const projects = s.projects.filter((p) => p.areaId === area.id).sort(byPosition);
    if (projects.length === 0) rows.push([area.name]);
    for (const p of projects) {
      const archived = p.archived ? 'Yes' : '';
      const entries = s.entries
        .filter((e) => e.projectId === p.id)
        .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
      if (entries.length === 0) rows.push([area.name, p.name, archived]);
      for (const e of entries) {
        const occ = s.occurrences.filter((o) => o.entryId === e.id).sort((a, b) => (a.day < b.day ? -1 : 1));
        const days = (status: string) => occ.filter((o) => o.status === status).map((o) => o.day).join('; ');
        rows.push([
          area.name,
          p.name,
          archived,
          KIND[e.kind],
          e.text,
          e.note ?? '',
          e.start,
          e.end ?? '',
          e.time ?? '',
          e.hard ? 'Yes' : '',
          e.closedOn ?? '',
          e.repeat ? e.repeat.weekdays.map((d) => WEEKDAY[d]).join(' ') : '',
          e.repeat?.until ?? '',
          days('done'),
          days('missed'),
          days('replaced'),
          e.calendar === true ? 'Show' : e.calendar === false ? 'Hide' : '',
        ]);
      }
    }
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function exportFileName(today: Day): string {
  return `Tasks ${today}.csv`;
}

/** Starts the download in the browser. The byte-order mark makes Excel read the text as UTF-8. */
export function downloadCsv(s: Snapshot, today: Day): void {
  const blob = new Blob(['﻿' + toCsv(s)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = exportFileName(today);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
