import * as api from '@/lib/api';
import type { BrainGraph, BrainGraphNode, Note, NoteType } from '@/lib/types';

/**
 * What the brain screen knows about notes without drawing anything: paths and
 * names, which notes are protected, filtering, backlinks, and saving a note
 * when it may have changed on disk in the meantime.
 */

/* ── Types of note ────────────────────────────────────────── */

export const NOTE_TYPES: readonly NoteType[] = [
  'profile',
  'instructions',
  'memory',
  'conversation',
  'project',
  'document',
  'context',
  'resolution',
  'note',
];

/** The theme token each type of note is drawn with. Both themes define them. */
export const TYPE_COLOUR_VAR: Record<NoteType, string> = {
  profile: '--cat-green',
  instructions: '--cat-teal',
  memory: '--cat-violet',
  conversation: '--cat-blue',
  project: '--cat-orange',
  document: '--cat-amber',
  context: '--cat-pink',
  resolution: '--cat-red',
  note: '--cat-grey',
};

/** A type the interface knows; anything newer from the API is shown as a plain note. */
export function knownType(type: string): NoteType {
  return (NOTE_TYPES as readonly string[]).includes(type) ? (type as NoteType) : 'note';
}

/** How many notes there are of each type, in the fixed order of `NOTE_TYPES`. */
export function typeCounts(nodes: BrainGraphNode[]): { type: NoteType; count: number }[] {
  const counts = new Map<NoteType, number>();
  for (const node of nodes) {
    const type = knownType(node.type);
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return NOTE_TYPES.filter((type) => counts.has(type)).map((type) => ({ type, count: counts.get(type)! }));
}

/* ── Paths and names ──────────────────────────────────────── */

/** NOVA reads these two at fixed paths: they can be edited, never moved or deleted. */
const PROTECTED = new Set(['profile.md', 'instructions.md']);

export function isProtected(path: string): boolean {
  return PROTECTED.has(path.replace(/^\/+/, '').toLowerCase());
}

/** `projects/alpha/notes/Plan.md` → `Plan` */
export function noteName(path: string): string {
  return (path.split('/').pop() ?? path).replace(/\.md$/i, '');
}

/** `projects/alpha/notes/Plan.md` → `projects/alpha/notes/` ('' at the top of the vault). */
export function noteFolder(path: string): string {
  const cut = path.lastIndexOf('/');
  return cut === -1 ? '' : path.slice(0, cut + 1);
}

/**
 * A name the user typed, made safe as a file name: no path separators, none of
 * the characters a file system or a wikilink trips on, no `.md` typed by habit.
 */
export function cleanNoteName(name: string): string {
  return name
    .replace(/\.md$/i, '')
    .replace(/[\\/:*?"<>|#^[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '');
}

/** The path of a note called `name` in `folder`, or null when the name is empty once cleaned. */
export function notePath(folder: string, name: string): string | null {
  const clean = cleanNoteName(name);
  if (!clean) return null;
  const dir = folder.replace(/^\/+/, '');
  return `${dir && !dir.endsWith('/') ? `${dir}/` : dir}${clean}.md`;
}

/** The same note under a new name, in the folder it is already in. */
export function renamedPath(path: string, name: string): string | null {
  return notePath(noteFolder(path), name);
}

export function pathExists(path: string, paths: string[]): boolean {
  const wanted = path.toLowerCase();
  return paths.some((p) => p.toLowerCase() === wanted);
}

/** Where a new note can go. The folder decides what type of note it becomes. */
export type NewNotePlace = { kind: 'memory' } | { kind: 'context' } | { kind: 'project'; slug: string };

export function placeFolder(place: NewNotePlace): string {
  if (place.kind === 'memory') return 'memories/';
  if (place.kind === 'context') return 'context/';
  return `projects/${place.slug}/notes/`;
}

/* ── Lists ────────────────────────────────────────────────── */

/** Case- and accent-insensitive form used to match what the user types. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Notes whose title or path contains every word of `query`, sorted by title. */
export function filterNotes(
  nodes: BrainGraphNode[],
  query: string,
  hidden: ReadonlySet<NoteType> = new Set(),
): BrainGraphNode[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return nodes
    .filter((node) => {
      if (hidden.has(knownType(node.type))) return false;
      if (words.length === 0) return true;
      const text = fold(`${node.title} ${node.id}`);
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

/** The graph without the hidden types (and without the links that touched them). */
export function visibleGraph(graph: BrainGraph, hidden: ReadonlySet<NoteType>): BrainGraph {
  if (hidden.size === 0) return graph;
  const nodes = graph.nodes.filter((node) => !hidden.has(knownType(node.type)));
  const kept = new Set(nodes.map((node) => node.id));
  return { nodes, edges: graph.edges.filter((edge) => kept.has(edge.source) && kept.has(edge.target)) };
}

/** Notes that link to `path`, sorted by title, each once. */
export function backlinks(graph: BrainGraph, path: string): BrainGraphNode[] {
  const sources = new Set(graph.edges.filter((e) => e.target === path && e.source !== path).map((e) => e.source));
  return graph.nodes.filter((node) => sources.has(node.id)).sort((a, b) => a.title.localeCompare(b.title));
}

/* ── Saving ───────────────────────────────────────────────── */

export type SaveOutcome =
  | { kind: 'saved'; note: Note }
  /** The file changed on disk (Obsidian, another tab, NOVA itself) since it was read. */
  | { kind: 'conflict' };

function isConflict(err: unknown): boolean {
  return err instanceof api.ApiError && err.status === 409;
}

/** Save `body` over the version of the note that was read. Other failures are thrown. */
export async function saveNoteBody(note: Pick<Note, 'path' | 'mtime'>, body: string): Promise<SaveOutcome> {
  try {
    return { kind: 'saved', note: await api.saveNote({ path: note.path, body, mtime: note.mtime }) };
  } catch (err) {
    if (isConflict(err)) return { kind: 'conflict' };
    throw err;
  }
}

/**
 * Keep the user's text after a conflict: read the note again for its current
 * version, then save over that. If it changes yet again in between, that is
 * another conflict and nothing is written.
 */
export async function overwriteNote(path: string, body: string): Promise<SaveOutcome> {
  const latest = await api.getNote(path);
  return saveNoteBody(latest, body);
}

/** Why a note could not be loaded, in the terms the panel shows. */
export function loadFailure(err: unknown): 'missing' | 'unavailable' | 'error' {
  if (err instanceof api.ApiError && err.status === 404) return 'missing';
  return api.isUnavailable(err) ? 'unavailable' : 'error';
}
