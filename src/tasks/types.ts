export type Day = string;            // 'YYYY-MM-DD'
export type Kind = 'todo' | 'waiting' | 'date';
export interface Area { id: string; name: string; position: number }
export interface Project { id: string; areaId: string; name: string; position: number; archived: boolean }
export interface Repeat { weekdays: number[]; until: Day }   // 0 = Sunday ... 6 = Saturday
export interface Entry {
  id: string; projectId: string; kind: Kind; text: string; note: string | null;
  start: Day;            // todo/waiting: first day; date: the day
  end: Day | null;       // todo: planned end; waiting: expected end; date: always null
  time: string | null;   // 'HH:MM'
  hard: boolean;         // todo or date only
  closedOn: Day | null;  // day it was ticked or closed; always null for a repeating entry
  repeat: Repeat | null; // todo or date only
  calendar?: boolean | null; // in the calendar feed: true or false overrides the default; null or missing uses it
}
export type OccurrenceStatus = 'done' | 'missed' | 'replaced';
export interface Occurrence { entryId: string; day: Day; status: OccurrenceStatus }
export interface Snapshot { areas: Area[]; projects: Project[]; entries: Entry[]; occurrences: Occurrence[] }
