/**
 * Projects: the colour palette, the local stand-in used while the API is out
 * of reach, and the one-off move of the old localStorage folders to the API.
 *
 * Everything here is pure — storage and the network are passed in — so the
 * migration can be tested without a browser.
 */

import type { Project } from './types';

/* ── Colours ──────────────────────────────────────────────── */

/** Palette keys a project can take; each maps to a `--cat-*` design token. */
export const PROJECT_COLOURS = ['green', 'teal', 'blue', 'violet', 'pink', 'red', 'orange', 'amber', 'grey'] as const;
export type ProjectColour = (typeof PROJECT_COLOURS)[number];

const DEFAULT_COLOUR: ProjectColour = 'green';

/**
 * The CSS colour for a project's stored `color`.
 *
 * A palette key resolves to its token, so it follows the theme. Anything else
 * the API might hold (a hex value set by another client) is used as it is.
 */
export function projectColour(color: string | null | undefined): string {
  if (!color) return `var(--cat-${DEFAULT_COLOUR})`;
  if ((PROJECT_COLOURS as readonly string[]).includes(color)) return `var(--cat-${color})`;
  return /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : `var(--cat-${DEFAULT_COLOUR})`;
}

export function slugify(name: string): string {
  return (
    name
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'project'
  );
}

/* ── Folders kept in localStorage ─────────────────────────── */

/**
 * A folder as the old interface stored it. The same shape now also holds a
 * project created while the API was unreachable, which is why `color` and
 * `instructions` are optional additions.
 */
export interface LegacyFolder {
  id: string;
  name: string;
  icon?: string;
  color?: string | null;
  instructions?: string;
}

/** The namespace is a constant: NOVA runs on one person's machine. */
export const LEGACY_FOLDERS_KEY = 'nova-chat-folders:local-dev';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readLegacyFolders(storage: Storage): LegacyFolder[] {
  try {
    const raw = storage.getItem(LEGACY_FOLDERS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (f): f is LegacyFolder => !!f && typeof f.id === 'string' && typeof f.name === 'string',
    );
  } catch {
    return [];
  }
}

/** Write what is left; an empty list clears the key altogether. */
export function writeLegacyFolders(storage: Storage, folders: LegacyFolder[]): void {
  try {
    if (folders.length === 0) storage.removeItem(LEGACY_FOLDERS_KEY);
    else storage.setItem(LEGACY_FOLDERS_KEY, JSON.stringify(folders));
  } catch {
    /* quota or private mode — nothing to do about it */
  }
}

/** A project that exists only in this browser, until the API can take it. */
export interface WorkspaceProject extends Project {
  local?: boolean;
}

export function localProject(folder: LegacyFolder, chatCount: number): WorkspaceProject {
  return {
    id: folder.id,
    name: folder.name,
    slug: slugify(folder.name),
    color: folder.color ?? null,
    instructions: folder.instructions ?? '',
    created_at: '',
    chat_count: chatCount,
    document_count: 0,
    local: true,
  };
}

/* ── Migration ────────────────────────────────────────────── */

export interface MigrationInput {
  folders: LegacyFolder[];
  /** Which folder each chat sits in, by chat id. */
  chatFolders: Record<string, string>;
  createProject: (data: { name: string; color?: string | null }) => Promise<Project>;
  updateProject: (id: string, data: { instructions: string }) => Promise<unknown>;
  assignChat: (chatId: string, projectId: string) => Promise<unknown>;
  /** True when an error means the API is not there, as opposed to "it said no". */
  isUnavailable: (err: unknown) => boolean;
}

export interface MigrationResult {
  /** Projects the API created, in folder order. */
  created: Project[];
  /** Old folder id → new project id. */
  idMap: Record<string, string>;
  /** Folders that could not be created and stay in localStorage for the next try. */
  remaining: LegacyFolder[];
  /** The API stopped answering part-way through. */
  unavailable: boolean;
}

/**
 * Create each old folder as a project through the API and move its chats over.
 *
 * It is safe to run again: a folder leaves `remaining` only once its project
 * exists, so nothing is created twice, and when the API is unreachable every
 * folder simply stays where it was. A chat that cannot be moved (it may only
 * ever have existed in this browser) does not hold its folder back.
 */
export async function migrateFolders(input: MigrationInput): Promise<MigrationResult> {
  const result: MigrationResult = { created: [], idMap: {}, remaining: [], unavailable: false };

  for (const folder of input.folders) {
    if (result.unavailable) {
      result.remaining.push(folder);
      continue;
    }

    let project: Project;
    try {
      project = await input.createProject({ name: folder.name, color: folder.color ?? null });
    } catch (err) {
      if (input.isUnavailable(err)) result.unavailable = true;
      result.remaining.push(folder);
      continue;
    }

    result.created.push(project);
    result.idMap[folder.id] = project.id;

    if (folder.instructions) {
      await input.updateProject(project.id, { instructions: folder.instructions }).catch(() => undefined);
    }
    const chatIds = Object.keys(input.chatFolders).filter((chatId) => input.chatFolders[chatId] === folder.id);
    for (const chatId of chatIds) {
      await input.assignChat(chatId, project.id).catch(() => undefined);
    }
  }

  return result;
}
