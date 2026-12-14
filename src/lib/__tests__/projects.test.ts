import { describe, expect, it, vi } from 'vitest';
import {
  LEGACY_FOLDERS_KEY,
  migrateFolders,
  projectColour,
  readLegacyFolders,
  slugify,
  writeLegacyFolders,
  type LegacyFolder,
} from '../projects';
import type { Project } from '../types';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
}

const project = (id: string, name: string): Project => ({
  id,
  name,
  slug: slugify(name),
  color: null,
  instructions: '',
  created_at: '2026-01-01T00:00:00Z',
  chat_count: 0,
  document_count: 0,
});

const folders: LegacyFolder[] = [
  { id: 'f1', name: 'Work', icon: 'briefcase' },
  { id: 'f2', name: 'Home', icon: 'home' },
];

const unavailable = (err: unknown) => err instanceof TypeError;

describe('migrateFolders', () => {
  it('creates a project per folder and moves its chats', async () => {
    const createProject = vi.fn(async ({ name }: { name: string }) => project(`p-${name}`, name));
    const assignChat = vi.fn(async () => undefined);

    const result = await migrateFolders({
      folders,
      chatFolders: { c1: 'f1', c2: 'f2', c3: 'f1' },
      createProject,
      updateProject: vi.fn(async () => undefined),
      assignChat,
      isUnavailable: unavailable,
    });

    expect(result.idMap).toEqual({ f1: 'p-Work', f2: 'p-Home' });
    expect(result.remaining).toEqual([]);
    expect(result.unavailable).toBe(false);
    expect(assignChat.mock.calls).toEqual([
      ['c1', 'p-Work'],
      ['c3', 'p-Work'],
      ['c2', 'p-Home'],
    ]);
  });

  it('keeps every folder when the API is unreachable, and stops asking', async () => {
    const createProject = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });

    const result = await migrateFolders({
      folders,
      chatFolders: { c1: 'f1' },
      createProject,
      updateProject: vi.fn(),
      assignChat: vi.fn(),
      isUnavailable: unavailable,
    });

    expect(result.unavailable).toBe(true);
    expect(result.remaining).toEqual(folders);
    expect(result.created).toEqual([]);
    expect(createProject).toHaveBeenCalledTimes(1);
  });

  it('keeps only the folder the API refused and carries on with the rest', async () => {
    const createProject = vi.fn(async ({ name }: { name: string }) => {
      if (name === 'Work') throw new Error('422');
      return project('p2', name);
    });

    const result = await migrateFolders({
      folders,
      chatFolders: {},
      createProject,
      updateProject: vi.fn(),
      assignChat: vi.fn(),
      isUnavailable: unavailable,
    });

    expect(result.unavailable).toBe(false);
    expect(result.remaining).toEqual([folders[0]]);
    expect(result.idMap).toEqual({ f2: 'p2' });
  });

  it('a chat that cannot be moved does not hold its folder back', async () => {
    const result = await migrateFolders({
      folders: [folders[0]],
      chatFolders: { ghost: 'f1' },
      createProject: async ({ name }) => project('p1', name),
      updateProject: vi.fn(),
      assignChat: async () => {
        throw new Error('404');
      },
      isUnavailable: unavailable,
    });

    expect(result.remaining).toEqual([]);
    expect(result.idMap).toEqual({ f1: 'p1' });
  });

  it('carries over instructions written while offline', async () => {
    const updateProject = vi.fn(async () => undefined);
    await migrateFolders({
      folders: [{ id: 'f1', name: 'Work', instructions: 'Be brief.' }],
      chatFolders: {},
      createProject: async ({ name }) => project('p1', name),
      updateProject,
      assignChat: vi.fn(),
      isUnavailable: unavailable,
    });
    expect(updateProject).toHaveBeenCalledWith('p1', { instructions: 'Be brief.' });
  });
});

describe('legacy folder storage', () => {
  it('reads what the old interface stored and ignores junk', () => {
    const storage = memoryStorage({
      [LEGACY_FOLDERS_KEY]: JSON.stringify([{ id: 'f1', name: 'Work', icon: 'x' }, { nope: true }, null]),
    });
    expect(readLegacyFolders(storage)).toEqual([{ id: 'f1', name: 'Work', icon: 'x' }]);
    expect(readLegacyFolders(memoryStorage({ [LEGACY_FOLDERS_KEY]: '{broken' }))).toEqual([]);
    expect(readLegacyFolders(memoryStorage())).toEqual([]);
  });

  it('clears the key once nothing is left', () => {
    const storage = memoryStorage({ [LEGACY_FOLDERS_KEY]: '[]' });
    writeLegacyFolders(storage, folders);
    expect(JSON.parse(storage.data.get(LEGACY_FOLDERS_KEY)!)).toEqual(folders);
    writeLegacyFolders(storage, []);
    expect(storage.data.has(LEGACY_FOLDERS_KEY)).toBe(false);
  });
});

describe('projectColour', () => {
  it('maps palette keys to tokens and passes hex through', () => {
    expect(projectColour('teal')).toBe('var(--cat-teal)');
    expect(projectColour('#ff8800')).toBe('#ff8800');
    expect(projectColour(null)).toBe('var(--cat-green)');
    expect(projectColour('url(javascript:1)')).toBe('var(--cat-green)');
  });
});

describe('slugify', () => {
  it.each([
    ['Tax return 2026', 'tax-return-2026'],
    ['  Diseño & código  ', 'diseno-codigo'],
    ['***', 'project'],
  ])('%s -> %s', (name, slug) => expect(slugify(name)).toBe(slug));
});
