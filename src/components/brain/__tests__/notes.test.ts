import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrainGraph, BrainGraphNode, Note, NoteType } from '@/lib/types';

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  getNote: vi.fn(),
  saveNote: vi.fn(),
}));

import * as api from '@/lib/api';
import {
  backlinks,
  cleanNoteName,
  filterNotes,
  isProtected,
  knownType,
  loadFailure,
  noteFolder,
  noteName,
  notePath,
  overwriteNote,
  pathExists,
  placeFolder,
  renamedPath,
  saveNoteBody,
  typeCounts,
  visibleGraph,
} from '../notes';

const getNote = vi.mocked(api.getNote);
const saveNote = vi.mocked(api.saveNote);

const node = (id: string, title: string, type: NoteType = 'memory'): BrainGraphNode => ({
  id,
  title,
  type,
  project: null,
});

const note = (overrides: Partial<Note> = {}): Note => ({
  path: 'memories/Tea.md',
  title: 'Tea',
  type: 'memory',
  project: null,
  meta: {},
  body: 'Likes green tea.',
  mtime: 'v1',
  ...overrides,
});

const graph: BrainGraph = {
  nodes: [
    node('profile.md', 'Profile', 'profile'),
    node('memories/Tea.md', 'Tea'),
    node('memories/Café.md', 'Café habits'),
    node('conversations/2026-01-01.md', 'New year chat', 'conversation'),
  ],
  edges: [
    { source: 'conversations/2026-01-01.md', target: 'memories/Tea.md' },
    { source: 'profile.md', target: 'memories/Tea.md' },
    { source: 'profile.md', target: 'memories/Tea.md' },
    { source: 'memories/Tea.md', target: 'memories/Tea.md' },
    { source: 'memories/Tea.md', target: 'memories/Café.md' },
  ],
};

describe('note paths', () => {
  it('splits a path into folder and name', () => {
    expect(noteName('projects/alpha/notes/Plan.md')).toBe('Plan');
    expect(noteFolder('projects/alpha/notes/Plan.md')).toBe('projects/alpha/notes/');
    expect(noteName('profile.md')).toBe('profile');
    expect(noteFolder('profile.md')).toBe('');
  });

  it('protects the two notes NOVA reads at fixed paths, and only those', () => {
    expect(isProtected('profile.md')).toBe(true);
    expect(isProtected('Instructions.md')).toBe(true);
    expect(isProtected('/profile.md')).toBe(true);
    expect(isProtected('memories/profile.md')).toBe(false);
    expect(isProtected('memories/Tea.md')).toBe(false);
  });

  it('cleans a typed name into a safe file name', () => {
    expect(cleanNoteName('  Holiday   plans  ')).toBe('Holiday plans');
    expect(cleanNoteName('a/b\\c: d?')).toBe('a b c d');
    expect(cleanNoteName('Plan.md')).toBe('Plan');
    expect(cleanNoteName('[[link]]#x')).toBe('link x');
    expect(cleanNoteName('..')).toBe('');
    expect(cleanNoteName(' / ')).toBe('');
  });

  it('builds the path of a new note from where it goes', () => {
    expect(notePath(placeFolder({ kind: 'memory' }), 'Tea')).toBe('memories/Tea.md');
    expect(notePath(placeFolder({ kind: 'context' }), 'CV')).toBe('context/CV.md');
    expect(notePath(placeFolder({ kind: 'project', slug: 'alpha' }), 'Plan')).toBe('projects/alpha/notes/Plan.md');
    expect(notePath('', 'Loose')).toBe('Loose.md');
    expect(notePath('memories/', '   ')).toBeNull();
  });

  it('renames a note inside its own folder', () => {
    expect(renamedPath('projects/alpha/notes/Plan.md', 'Roadmap')).toBe('projects/alpha/notes/Roadmap.md');
    expect(renamedPath('memories/Tea.md', '../escape')).toBe('memories/escape.md');
    expect(renamedPath('memories/Tea.md', '')).toBeNull();
  });

  it('spots a name that is taken, whatever the case', () => {
    expect(pathExists('memories/tea.md', ['memories/Tea.md'])).toBe(true);
    expect(pathExists('memories/Coffee.md', ['memories/Tea.md'])).toBe(false);
  });
});

describe('note lists', () => {
  it('treats a type it does not know as a plain note', () => {
    expect(knownType('memory')).toBe('memory');
    expect(knownType('something-new')).toBe('note');
  });

  it('counts notes per type in a fixed order', () => {
    expect(typeCounts(graph.nodes)).toEqual([
      { type: 'profile', count: 1 },
      { type: 'memory', count: 2 },
      { type: 'conversation', count: 1 },
    ]);
    expect(typeCounts([])).toEqual([]);
  });

  it('filters by every word, ignoring case and accents, over title and path', () => {
    expect(filterNotes(graph.nodes, 'cafe').map((n) => n.id)).toEqual(['memories/Café.md']);
    expect(filterNotes(graph.nodes, 'MEMORIES tea').map((n) => n.id)).toEqual(['memories/Tea.md']);
    expect(filterNotes(graph.nodes, 'tea coffee')).toEqual([]);
  });

  it('sorts by title and leaves hidden types out', () => {
    expect(filterNotes(graph.nodes, '').map((n) => n.title)).toEqual(['Café habits', 'New year chat', 'Profile', 'Tea']);
    expect(filterNotes(graph.nodes, '', new Set<NoteType>(['memory'])).map((n) => n.title)).toEqual([
      'New year chat',
      'Profile',
    ]);
  });

  it('removes hidden types from the graph together with their links', () => {
    const shown = visibleGraph(graph, new Set<NoteType>(['conversation']));
    expect(shown.nodes.map((n) => n.id)).not.toContain('conversations/2026-01-01.md');
    expect(shown.edges.some((e) => e.source === 'conversations/2026-01-01.md')).toBe(false);
    expect(shown.edges).toHaveLength(4);
    expect(visibleGraph(graph, new Set())).toBe(graph);
  });

  it('lists the notes that link to a note, once each, never itself', () => {
    expect(backlinks(graph, 'memories/Tea.md').map((n) => n.id)).toEqual(['conversations/2026-01-01.md', 'profile.md']);
    expect(backlinks(graph, 'profile.md')).toEqual([]);
  });
});

describe('saving a note', () => {
  beforeEach(() => {
    getNote.mockReset();
    saveNote.mockReset();
  });

  it('sends back the version the note was read with', async () => {
    const saved = note({ body: 'New text', mtime: 'v2' });
    saveNote.mockResolvedValue(saved);
    await expect(saveNoteBody(note(), 'New text')).resolves.toEqual({ kind: 'saved', note: saved });
    expect(saveNote).toHaveBeenCalledWith({ path: 'memories/Tea.md', body: 'New text', mtime: 'v1' });
  });

  it('reports a conflict when the note changed on disk', async () => {
    saveNote.mockRejectedValue(new api.ApiError(409, 'changed'));
    await expect(saveNoteBody(note(), 'Mine')).resolves.toEqual({ kind: 'conflict' });
  });

  it('lets any other failure through', async () => {
    saveNote.mockRejectedValue(new api.ApiError(500, 'boom'));
    await expect(saveNoteBody(note(), 'Mine')).rejects.toMatchObject({ status: 500 });
    saveNote.mockRejectedValue(new TypeError('network'));
    await expect(saveNoteBody(note(), 'Mine')).rejects.toBeInstanceOf(TypeError);
  });

  it('overwrites only after reading the current version again', async () => {
    getNote.mockResolvedValue(note({ body: 'Edited in Obsidian', mtime: 'v7' }));
    const saved = note({ body: 'Mine', mtime: 'v8' });
    saveNote.mockResolvedValue(saved);
    await expect(overwriteNote('memories/Tea.md', 'Mine')).resolves.toEqual({ kind: 'saved', note: saved });
    expect(getNote).toHaveBeenCalledWith('memories/Tea.md');
    expect(saveNote).toHaveBeenCalledWith({ path: 'memories/Tea.md', body: 'Mine', mtime: 'v7' });
    expect(getNote.mock.invocationCallOrder[0]).toBeLessThan(saveNote.mock.invocationCallOrder[0]);
  });

  it('writes nothing if the note changes yet again while overwriting', async () => {
    getNote.mockResolvedValue(note({ mtime: 'v7' }));
    saveNote.mockRejectedValue(new api.ApiError(409, 'changed'));
    await expect(overwriteNote('memories/Tea.md', 'Mine')).resolves.toEqual({ kind: 'conflict' });
  });

  it('does not write when the note cannot be read again', async () => {
    getNote.mockRejectedValue(new api.ApiError(404, 'gone'));
    await expect(overwriteNote('memories/Tea.md', 'Mine')).rejects.toMatchObject({ status: 404 });
    expect(saveNote).not.toHaveBeenCalled();
  });
});

describe('loadFailure', () => {
  it('tells a missing note from an unreachable API from a real error', () => {
    expect(loadFailure(new api.ApiError(404, 'no such note'))).toBe('missing');
    expect(loadFailure(new api.ApiError(503, ''))).toBe('unavailable');
    expect(loadFailure(new TypeError('Failed to fetch'))).toBe('unavailable');
    expect(loadFailure(new api.ApiError(500, 'boom'))).toBe('error');
  });
});
