import type { Area, Project, Snapshot } from '../types';
import type { Change } from '../actions';

// Data access for the app. apply(change) has the same meaning as
// applyChange in actions.ts: delete entries (and their occurrences),
// delete occurrences by (entryId, day), upsert entries by id, upsert
// occurrences by (entryId, day). load() returns copies.
export interface Store {
  load(): Promise<Snapshot>;
  saveAreas(areas: Area[]): Promise<void>; // upsert by id
  saveProjects(projects: Project[]): Promise<void>; // upsert by id
  apply(change: Change): Promise<void>;
}
