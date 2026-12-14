/**
 * The Google Drive browser's moving parts, kept free of React so they can be
 * tested without a browser: where the user is (a place and the folders
 * opened in it), what they ticked (kept across folders), how a page of items
 * joins the ones already shown, and how an import's progress and summary
 * read.
 */

import type { DriveCrumb, DriveImport, DriveItem, DrivePlace, DriveSkipReason } from '@/lib/types';

/* ── Where the user is ────────────────────────────────────── */

export const MY_DRIVE = 'my-drive';

/** The limits the API applies to a folder import (`brain/imports.py`). */
export const FOLDER_LIMITS = { depth: 5, files: 500 };

/** A day in the interface's language: "3 Mar 2026", "3 mar 2026". */
export function formatDay(iso: string | null | undefined, lang: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}


export interface Location {
  place: string;
  /** Folders opened inside the place, top first; empty at the place itself. */
  trail: DriveCrumb[];
}

export const START: Location = { place: MY_DRIVE, trail: [] };

/** The folder being shown, or `null` at the place itself. */
export function currentFolder(location: Location): string | null {
  return location.trail.length ? location.trail[location.trail.length - 1].id : null;
}

export function openPlace(place: string): Location {
  return { place, trail: [] };
}

/** One level down, into a folder of the list. */
export function openFolder(location: Location, folder: { id: string; name: string }): Location {
  return { place: location.place, trail: [...location.trail, { id: folder.id, name: folder.name }] };
}

/** Back to a breadcrumb: `-1` is the place itself. */
export function goToCrumb(location: Location, index: number): Location {
  return { place: location.place, trail: index < 0 ? [] : location.trail.slice(0, index + 1) };
}

/** The key that names one list: a new key starts a new list. */
export function listKey(location: Location, query: string): string {
  return `${location.place}/${currentFolder(location) ?? ''}?${query.trim()}`;
}

/** The fixed places have the interface's names; a shared drive has its own. */
export function placeName(place: DrivePlace, t: (key: string) => string): string {
  return place.kind === 'shared_drive' ? place.name || t('projects.drive.place.sharedDrive') : t(`projects.drive.place.${place.kind}`);
}

/* ── Pages of items ───────────────────────────────────────── */

/** Items of the next page after the ones shown, without one twice. */
export function appendPage(shown: readonly DriveItem[], next: readonly DriveItem[]): DriveItem[] {
  const ids = new Set(shown.map((item) => item.id));
  return [...shown, ...next.filter((item) => !ids.has(item.id))];
}

/* ── What the user ticked ─────────────────────────────────── */

/** Ticked items by id, kept whole so the footer can name them after the folder is left. */
export type DriveSelection = ReadonlyMap<string, DriveItem>;

/** Only folders and files NOVA can read can be ticked. */
export function selectable(item: DriveItem): boolean {
  return item.folder || item.supported;
}

export function toggleItem(selection: DriveSelection, item: DriveItem): Map<string, DriveItem> {
  const next = new Map(selection);
  if (next.has(item.id)) next.delete(item.id);
  else if (selectable(item)) next.set(item.id, item);
  return next;
}

export type PageSelectState = 'none' | 'some' | 'all';

/** For the "select all on this page" box: measured against what can be ticked here. */
export function pageSelectState(selection: DriveSelection, items: readonly DriveItem[]): PageSelectState {
  const candidates = items.filter(selectable);
  const count = candidates.filter((item) => selection.has(item.id)).length;
  if (count === 0) return 'none';
  return count === candidates.length ? 'all' : 'some';
}

/** Ticks everything on the page, or unticks it if it already was; elsewhere stays as it was. */
export function togglePage(selection: DriveSelection, items: readonly DriveItem[]): Map<string, DriveItem> {
  const next = new Map(selection);
  const candidates = items.filter(selectable);
  if (pageSelectState(selection, items) === 'all') for (const item of candidates) next.delete(item.id);
  else for (const item of candidates) next.set(item.id, item);
  return next;
}

export function selectionCounts(selection: DriveSelection): { total: number; folders: number; files: number } {
  let folders = 0;
  for (const item of selection.values()) if (item.folder) folders += 1;
  return { total: selection.size, folders, files: selection.size - folders };
}

/** The progress row's name: the one item's name, or none (the interface counts them). */
export function importLabel(selection: DriveSelection): string | undefined {
  return selection.size === 1 ? [...selection.values()][0].name : undefined;
}

/** What the API takes in one request. */
export const MAX_IMPORT_ITEMS = 200;

/* ── Imports ──────────────────────────────────────────────── */

export function isRunning(job: Pick<DriveImport, 'status'>): boolean {
  return job.status === 'listing' || job.status === 'importing' || job.status === 'saving';
}

export function canCancel(job: Pick<DriveImport, 'status'>): boolean {
  return job.status === 'listing' || job.status === 'importing';
}

/**
 * The imports to show, newest first, with an update merged in. An update
 * older than what is shown (events can overtake a poll) is ignored.
 */
export function mergeImport(jobs: readonly DriveImport[], update: DriveImport): DriveImport[] {
  const index = jobs.findIndex((job) => job.id === update.id);
  if (index < 0) return [update, ...jobs];
  const current = jobs[index];
  if (!isRunning(current) && isRunning(update)) return [...jobs];
  if (isRunning(current) && isRunning(update) && update.done < current.done) return [...jobs];
  const next = [...jobs];
  next[index] = update;
  return next;
}

/** Percent done, for the bar; listing has no total yet. */
export function progressPercent(job: DriveImport): number | null {
  if (job.status === 'listing' || job.total === 0) return null;
  return Math.min(100, Math.round((job.done / job.total) * 100));
}

/** The order the reasons are listed in a summary. */
const SKIP_ORDER: DriveSkipReason[] = ['unchanged', 'video', 'image', 'audio', 'archive', 'other', 'no_text', 'too_large', 'limit'];

/** "12 videos skipped", "3 unchanged"…: the reasons with their counts, the largest kinds first. */
export function skippedReasons(job: DriveImport): { reason: DriveSkipReason; n: number }[] {
  return SKIP_ORDER.map((reason) => ({ reason, n: job.skipped[reason] ?? 0 })).filter((entry) => entry.n > 0);
}

/** Failures grouped by reason, each with the first few names. */
export function failureGroups(job: DriveImport, max = 3): { reason: string; n: number; names: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const failure of job.failures) {
    const names = groups.get(failure.reason) ?? [];
    names.push(failure.name);
    groups.set(failure.reason, names);
  }
  return [...groups.entries()].map(([reason, names]) => ({ reason, n: names.length, names: names.slice(0, max) }));
}

/** Whether an import that ended brought anything into the project (the list needs fetching again). */
export function changedDocuments(job: DriveImport): boolean {
  return job.imported + job.updated > 0;
}

/** "Drive › Marketing › 2026": where a document came from, when an import remembered it. */
export function originOf(document: { kind: string; source_path?: string | null }, service: string): string | null {
  if (!document.source_path) return null;
  return [service, document.source_path].join(' › ');
}
