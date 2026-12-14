import type { Area, Project, Snapshot } from '../types';
import type { Change } from '../actions';

// Data access for the app. apply(change) has the same meaning as
// applyChange in actions.ts: delete entries (and their occurrences),
// delete occurrences by (entryId, day), upsert entries by id, upsert
// occurrences by (entryId, day). load() returns copies.

/** The rejection message of deleteArea when projects still reference the area. */
export const AREA_IN_USE = 'Category still has projects.';
export interface Store {
  load(): Promise<Snapshot>;
  saveAreas(areas: Area[]): Promise<void>; // upsert by id
  saveProjects(projects: Project[]): Promise<void>; // upsert by id
  // Removes the area; rejects with AREA_IN_USE while any project, archived or not, references it.
  deleteArea(id: string): Promise<void>;
  // Removes the project together with its entries and their occurrences.
  deleteProject(id: string): Promise<void>;
  apply(change: Change): Promise<void>;
}
