import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Note } from '@/lib/types';

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  getNote: vi.fn(),
  saveNote: vi.fn(),
}));

import { ApiError, getNote, saveNote } from '@/lib/api';
import { brainHref, NoteDocument } from '../noteDocument';

const get = vi.mocked(getNote);
const save = vi.mocked(saveNote);

const note = (body: string, mtime = '1'): Note => ({
  path: 'profile.md',
  title: 'Profile',
  type: 'profile',
  project: null,
  meta: {},
  body,
  mtime,
});

const opened = async (body = 'I live in Valencia.') => {
  get.mockResolvedValueOnce(note(body, '1'));
  const doc = new NoteDocument('profile.md');
  await doc.load();
  return doc;
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe('NoteDocument.load', () => {
  it('reads the note and starts clean', async () => {
    const doc = await opened();
    expect(get).toHaveBeenCalledWith('profile.md');
    expect(doc.getState()).toMatchObject({ phase: 'ready', saved: 'I live in Valencia.', draft: 'I live in Valencia.' });
    expect(doc.dirty).toBe(false);
  });

  it('starts an empty page for a note that does not exist yet, and creates it on save', async () => {
    get.mockRejectedValueOnce(new ApiError(404, 'Note not found'));
    const doc = new NoteDocument('instructions.md');
    await doc.load();
    expect(doc.getState()).toMatchObject({ phase: 'ready', draft: '' });

    doc.setDraft('Be brief.');
    save.mockResolvedValueOnce(note('Be brief.', '5'));
    expect(await doc.save()).toBe('saved');
    expect(save).toHaveBeenCalledWith({ path: 'instructions.md', body: 'Be brief.' });
  });

  it('reads an API that is down or too old as unavailable', async () => {
    const doc = new NoteDocument('profile.md');
    get.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await doc.load();
    expect(doc.getState().phase).toBe('unavailable');
    get.mockRejectedValueOnce(new ApiError(404, 'Not Found'));
    await doc.load();
    expect(doc.getState().phase).toBe('unavailable');
  });

  it('reports any other failure as an error', async () => {
    const doc = new NoteDocument('profile.md');
    get.mockRejectedValueOnce(new ApiError(500, 'boom'));
    await doc.load();
    expect(doc.getState().phase).toBe('error');
    expect(doc.dirty).toBe(false);
  });
});

describe('NoteDocument.save', () => {
  it('tracks unsaved changes', async () => {
    const doc = await opened();
    const listener = vi.fn();
    doc.subscribe(listener);
    doc.setDraft('I live in Madrid.');
    expect(doc.dirty).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    doc.setDraft('I live in Valencia.');
    expect(doc.dirty).toBe(false);
  });

  it('does nothing when there is nothing to save', async () => {
    const doc = await opened();
    expect(await doc.save()).toBe('nothing');
    expect(save).not.toHaveBeenCalled();
  });

  it('sends the version it was read with and keeps the new one', async () => {
    const doc = await opened();
    doc.setDraft('v2');
    save.mockResolvedValueOnce(note('v2', '2'));
    expect(await doc.save()).toBe('saved');
    expect(save).toHaveBeenCalledWith({ path: 'profile.md', body: 'v2', mtime: '1' });
    expect(doc.dirty).toBe(false);

    doc.setDraft('v3');
    save.mockResolvedValueOnce(note('v3', '3'));
    await doc.save();
    expect(save).toHaveBeenLastCalledWith({ path: 'profile.md', body: 'v3', mtime: '2' });
  });

  it('follows the text the API stored', async () => {
    const doc = await opened();
    doc.setDraft('my key is sk-123');
    save.mockResolvedValueOnce(note('my key is [removed]', '2'));
    await doc.save();
    expect(doc.getState().draft).toBe('my key is [removed]');
    expect(doc.dirty).toBe(false);
  });

  it('keeps what was typed while the save was in flight', async () => {
    const doc = await opened();
    doc.setDraft('v2');
    let finish!: (n: Note) => void;
    save.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const pending = doc.save();
    expect(doc.getState().saving).toBe(true);
    expect(await doc.save()).toBe('nothing'); // no double save
    doc.setDraft('v2 and more');
    finish(note('v2', '2'));
    await pending;
    expect(doc.getState()).toMatchObject({ saved: 'v2', draft: 'v2 and more', saving: false });
    expect(doc.dirty).toBe(true);
  });

  it('keeps the draft and reports a failed save', async () => {
    const doc = await opened();
    doc.setDraft('v2');
    save.mockRejectedValueOnce(new ApiError(500, 'disk full'));
    expect(await doc.save()).toBe('failed');
    expect(doc.getState()).toMatchObject({ draft: 'v2', saving: false, conflict: false });
    expect((doc.getState().error as Error).message).toBe('disk full');
    expect(doc.dirty).toBe(true);
  });
});

describe('NoteDocument conflicts (409)', () => {
  const conflicted = async () => {
    const doc = await opened();
    doc.setDraft('mine');
    save.mockRejectedValueOnce(new ApiError(409, 'The note changed on disk since it was opened.'));
    expect(await doc.save()).toBe('conflict');
    return doc;
  };

  it('keeps the draft and raises the conflict', async () => {
    const doc = await conflicted();
    expect(doc.getState()).toMatchObject({ conflict: true, draft: 'mine', saving: false });
    // Saving again would only be refused again.
    expect(await doc.save()).toBe('nothing');
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('reload takes the newest version and drops the draft', async () => {
    const doc = await conflicted();
    get.mockResolvedValueOnce(note('theirs', '7'));
    await doc.load();
    expect(doc.getState()).toMatchObject({ conflict: false, draft: 'theirs', saved: 'theirs' });
    doc.setDraft('theirs + mine');
    save.mockResolvedValueOnce(note('theirs + mine', '8'));
    await doc.save();
    expect(save).toHaveBeenLastCalledWith({ path: 'profile.md', body: 'theirs + mine', mtime: '7' });
  });

  it('"keep mine" saves over the newest version', async () => {
    const doc = await conflicted();
    get.mockResolvedValueOnce(note('theirs', '7'));
    save.mockResolvedValueOnce(note('mine', '8'));
    expect(await doc.overwrite()).toBe('saved');
    expect(save).toHaveBeenLastCalledWith({ path: 'profile.md', body: 'mine', mtime: '7' });
    expect(doc.getState()).toMatchObject({ conflict: false, draft: 'mine', saved: 'mine' });
  });

  it('"keep mine" reports a failure and stays in conflict', async () => {
    const doc = await conflicted();
    get.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await doc.overwrite()).toBe('failed');
    expect(doc.getState()).toMatchObject({ conflict: true, draft: 'mine', saving: false });
  });
});

describe('brainHref', () => {
  it('opens a wikilink target in the brain, adding .md', () => {
    expect(brainHref('conversations/2026-12-01 trip')).toBe('/brain?note=conversations%2F2026-12-01%20trip.md');
    expect(brainHref('profile.md')).toBe('/brain?note=profile.md');
    expect(brainHref('/memories/home ')).toBe('/brain?note=memories%2Fhome.md');
  });
});
