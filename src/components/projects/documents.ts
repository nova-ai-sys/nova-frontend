/**
 * The rules and the moving parts of a project's documents, kept free of React
 * so they can be tested without a browser: which files NOVA accepts, what a
 * failure means in plain words, the upload queue and the debounced search of
 * a connected drive.
 */

import {
  ApiError,
  addRemoteProjectDocument,
  deleteProjectDocuments,
  isUnavailable,
  listRemoteFiles,
  uploadProjectDocument,
} from '@/lib/api';
import type { ProjectDocument, RemoteFile } from '@/lib/types';

/* ── What NOVA accepts ────────────────────────────────────── */

/** The same list the API checks (`POST /projects/{id}/documents`). */
export const ACCEPTED_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'pptx', 'csv', 'txt', 'md'] as const;

/** For `<input type="file" accept>`. */
export const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.map((ext) => `.${ext}`).join(',');

/** The API answers 413 above this. */
export const MAX_FILE_MB = 50;
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;

export function extensionOf(name: string): string {
  return name.includes('.') ? (name.split('.').pop() ?? '').toLowerCase() : '';
}

/** Why something did not work, as a key the interface has a sentence for. */
export type FailureReason =
  | 'unsupported'
  | 'tooLarge'
  | 'empty'
  | 'unreadable'
  | 'noText'
  | 'notConnected'
  | 'notFound'
  | 'offline'
  | 'failed';

/** What is wrong with a file before it is even sent, or `null` when it can go. */
export function checkFile(file: { name: string; size: number }): FailureReason | null {
  if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(extensionOf(file.name))) return 'unsupported';
  if (file.size > MAX_FILE_BYTES) return 'tooLarge';
  if (file.size === 0) return 'empty';
  return null;
}

/** What a failed upload or a failed "add from a drive" means. */
export function failureReason(err: unknown): FailureReason {
  if (err instanceof ApiError) {
    if (err.status === 413) return 'tooLarge';
    // 409 is how the API says the drive is not signed in (or refused access).
    if (err.status === 409) return 'notConnected';
    if (err.status === 400) {
      if (/too large|larger than/i.test(err.message)) return 'tooLarge';
      if (/unsupported|not supported/i.test(err.message)) return 'unsupported';
      if (/no text/i.test(err.message)) return 'noText';
      return 'unreadable';
    }
    if (err.status === 404) return 'notFound';
  }
  return isUnavailable(err) ? 'offline' : 'failed';
}

/** What a failed search of a drive means: there a 404 is the API missing, not a file. */
export function searchFailureReason(err: unknown): FailureReason {
  if (err instanceof ApiError && err.status === 409) return 'notConnected';
  return isUnavailable(err) ? 'offline' : 'failed';
}

/* ── Naming a document's type ─────────────────────────────── */

export type DocumentType = 'pdf' | 'word' | 'excel' | 'powerpoint' | 'csv' | 'text' | 'markdown' | 'file';

const TYPE_BY_EXTENSION: Record<string, DocumentType> = {
  pdf: 'pdf',
  doc: 'word',
  docx: 'word',
  xls: 'excel',
  xlsx: 'excel',
  ppt: 'powerpoint',
  pptx: 'powerpoint',
  csv: 'csv',
  txt: 'text',
  md: 'markdown',
};

const TYPE_BY_MIME: [RegExp, DocumentType][] = [
  [/pdf/, 'pdf'],
  [/wordprocessingml|msword|google-apps\.document/, 'word'],
  [/spreadsheetml|ms-excel|google-apps\.spreadsheet/, 'excel'],
  [/presentationml|ms-powerpoint|google-apps\.presentation/, 'powerpoint'],
  [/csv/, 'csv'],
  [/markdown/, 'markdown'],
  [/^text\/plain/, 'text'],
];

/**
 * The kind of document, from its MIME type and failing that its name: a Google
 * Doc has no extension, and an upload's MIME can be empty.
 */
export function documentType(item: { name: string; mime?: string | null }): DocumentType {
  const mime = (item.mime ?? '').toLowerCase();
  const byMime = TYPE_BY_MIME.find(([pattern]) => pattern.test(mime));
  return byMime?.[1] ?? TYPE_BY_EXTENSION[extensionOf(item.name)] ?? 'file';
}

/* ── Upload queue ─────────────────────────────────────────── */

export type UploadStatus = 'waiting' | 'uploading' | 'done' | 'failed';

/** One file the user chose, and how far it got. */
export interface UploadItem {
  id: string;
  name: string;
  size: number;
  status: UploadStatus;
  reason?: FailureReason;
}

export interface QueuedUpload {
  item: UploadItem;
  /** Absent when the file was turned down before sending. */
  file?: File;
}

let uploadSeq = 0;

/** Turn chosen files into queue entries; the ones NOVA cannot take fail here, unsent. */
export function prepareUploads(files: readonly File[]): QueuedUpload[] {
  return files.map((file) => {
    const reason = checkFile(file);
    const item: UploadItem = {
      id: `upload-${++uploadSeq}`,
      name: file.name,
      size: file.size,
      status: reason ? 'failed' : 'waiting',
      ...(reason ? { reason } : {}),
    };
    return reason ? { item } : { item, file };
  });
}

/**
 * Send the queued files one after the other — reading a document keeps the
 * local machine busy, and in order the list fills the way the user chose it.
 * One file failing does not stop the rest. Resolves to the documents created.
 */
export async function runUploads(
  projectId: string,
  queue: readonly QueuedUpload[],
  on: {
    change: (id: string, patch: Partial<UploadItem>) => void;
    added: (document: ProjectDocument) => void;
  },
): Promise<ProjectDocument[]> {
  const created: ProjectDocument[] = [];
  for (const { item, file } of queue) {
    if (!file) continue;
    on.change(item.id, { status: 'uploading' });
    try {
      const document = await uploadProjectDocument(projectId, file);
      created.push(document);
      on.change(item.id, { status: 'done' });
      on.added(document);
    } catch (err) {
      on.change(item.id, { status: 'failed', reason: failureReason(err) });
    }
  }
  return created;
}

/* ── Files in Google Drive / OneDrive ─────────────────────── */

export type RemoteProvider = 'google' | 'microsoft';

export type RemoteSearchState =
  | { status: 'loading' }
  | { status: 'ready'; query: string; files: RemoteFile[] }
  | { status: 'failed'; reason: FailureReason };

export const SEARCH_DELAY_MS = 350;

/**
 * Search a connected drive as the user types: waits for a pause before asking,
 * and drops the answer to any question that has since been replaced.
 */
export function createRemoteSearch(
  provider: RemoteProvider,
  onState: (state: RemoteSearchState) => void,
  delay = SEARCH_DELAY_MS,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let disposed = false;
  let last = '';

  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    controller?.abort();
    controller = undefined;
  };

  const run = async (query: string) => {
    const mine = new AbortController();
    controller = mine;
    try {
      const files = await listRemoteFiles(provider, query, mine.signal);
      if (!disposed && !mine.signal.aborted) onState({ status: 'ready', query, files });
    } catch (err) {
      if (!disposed && !mine.signal.aborted) onState({ status: 'failed', reason: searchFailureReason(err) });
    }
  };

  const start = (query: string, wait: number) => {
    if (disposed) return;
    cancel();
    last = query.trim();
    onState({ status: 'loading' });
    if (wait <= 0) void run(last);
    else timer = setTimeout(() => void run(last), wait);
  };

  return {
    /** Search after the user stops typing. */
    search: (query: string) => start(query, delay),
    /** Search at once: the first list, or "try again". */
    searchNow: (query: string = last) => start(query, 0),
    dispose: () => {
      disposed = true;
      cancel();
    },
  };
}

/** Add a file from a drive to a project; throws what `failureReason` can read. */
export function addRemoteFile(projectId: string, provider: RemoteProvider, file: RemoteFile): Promise<ProjectDocument> {
  return addRemoteProjectDocument(projectId, provider, file.id);
}

/** How many documents the list opens with, and how many more each press of "show more" adds. */
export const DOCUMENTS_PER_STEP = 5;

/** How many documents to show after one more press. */
export function nextShown(shown: number, total: number): number {
  return Math.min(total, shown + DOCUMENTS_PER_STEP);
}

/** After documents are deleted: keep the reader roughly where they were, never below one step. */
export function shownAfterDelete(shown: number, remaining: number): number {
  const steps = Math.ceil(Math.min(shown, remaining) / DOCUMENTS_PER_STEP);
  return Math.max(DOCUMENTS_PER_STEP, steps * DOCUMENTS_PER_STEP);
}

/* ── Choosing several documents ───────────────────────────── */

/** The ids the user ticked. Kept as a set; every change makes a new one. */
export type Selection = ReadonlySet<string>;

export function toggleSelected(selection: Selection, id: string): Set<string> {
  const next = new Set(selection);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/**
 * Only the ids still in the list: a document deleted on its own, or gone after
 * a refresh, must not stay counted or be sent again.
 */
export function pruneSelection(selection: Selection, documents: readonly { id: string }[]): Set<string> {
  return new Set(documents.filter((d) => selection.has(d.id)).map((d) => d.id));
}

export type SelectAllState = 'none' | 'some' | 'all';

/** For the "select all" box: measured against every document, not only those shown. */
export function selectAllState(selection: Selection, documents: readonly { id: string }[]): SelectAllState {
  const count = documents.filter((d) => selection.has(d.id)).length;
  if (count === 0) return 'none';
  return count === documents.length ? 'all' : 'some';
}

/** The "select all" box: everything is chosen unless it already was, then nothing. */
export function toggleAll(selection: Selection, documents: readonly { id: string }[]): Set<string> {
  return selectAllState(selection, documents) === 'all' ? new Set() : new Set(documents.map((d) => d.id));
}

/** The names a confirmation lists, in the order of the list, and how many it leaves out. */
export function selectionPreview(
  selection: Selection,
  documents: readonly { id: string; name: string }[],
  max = 5,
): { names: string[]; more: number } {
  const chosen = documents.filter((d) => selection.has(d.id));
  return { names: chosen.slice(0, max).map((d) => d.name), more: Math.max(0, chosen.length - max) };
}

/** What the API takes in one request (`POST /projects/{id}/documents/delete`). */
export const MAX_DELETE_PER_REQUEST = 200;

/**
 * Delete documents, in parts of at most {@link MAX_DELETE_PER_REQUEST}. A part
 * that fails as a whole counts all its ids as failed; the rest still go.
 */
export async function deleteDocuments(
  projectId: string,
  ids: readonly string[],
): Promise<{ deleted: string[]; failed: string[] }> {
  const deleted: string[] = [];
  const failed: string[] = [];
  for (let i = 0; i < ids.length; i += MAX_DELETE_PER_REQUEST) {
    const part = ids.slice(i, i + MAX_DELETE_PER_REQUEST);
    try {
      const result = await deleteProjectDocuments(projectId, part);
      deleted.push(...result.deleted);
      failed.push(...result.failed);
    } catch {
      failed.push(...part);
    }
  }
  return { deleted, failed };
}
