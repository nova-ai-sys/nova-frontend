import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import type { ProjectDocument, RemoteFile } from '@/lib/types';
import {
  ACCEPT_ATTRIBUTE,
  MAX_FILE_BYTES,
  SEARCH_DELAY_MS,
  checkFile,
  createRemoteSearch,
  documentType,
  failureReason,
  prepareUploads,
  runUploads,
  searchFailureReason,
  type RemoteSearchState,
  type UploadItem,
} from '../documents';

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  uploadProjectDocument: vi.fn(),
  listRemoteFiles: vi.fn(),
}));

const upload = vi.mocked(api.uploadProjectDocument);
const listRemote = vi.mocked(api.listRemoteFiles);

const file = (name: string, size = 10) => ({ name, size }) as File;
const doc = (name: string): ProjectDocument => ({
  id: `doc-${name}`,
  project_id: 'p1',
  name,
  kind: 'upload',
  mime: '',
  size: 10,
  chunks: 1,
  note_path: `projects/p1/documents/${name}.md`,
  source_url: null,
  status: 'ready',
  added_at: '2026-01-02T10:00:00Z',
});
const remote = (name: string): RemoteFile => ({ id: name, name, mime: '', modified: null, url: null });

beforeEach(() => {
  upload.mockReset();
  listRemote.mockReset();
});

describe('checkFile', () => {
  it.each(['a.pdf', 'b.DOCX', 'c.xlsx', 'd.pptx', 'e.csv', 'f.txt', 'notes.v2.md'])('accepts %s', (name) => {
    expect(checkFile(file(name))).toBeNull();
  });

  it.each(['photo.png', 'old.doc', 'archive.zip', 'README', 'pdf'])('turns down %s as unsupported', (name) => {
    expect(checkFile(file(name))).toBe('unsupported');
  });

  it('turns down a file over the limit, and takes one exactly at it', () => {
    expect(checkFile(file('big.pdf', MAX_FILE_BYTES + 1))).toBe('tooLarge');
    expect(checkFile(file('big.pdf', MAX_FILE_BYTES))).toBeNull();
  });

  it('turns down an empty file', () => {
    expect(checkFile(file('empty.txt', 0))).toBe('empty');
  });

  it('offers the same types in the file chooser', () => {
    expect(ACCEPT_ATTRIBUTE.split(',').sort()).toEqual(['.csv', '.docx', '.md', '.pdf', '.pptx', '.txt', '.xlsx']);
  });
});

describe('failureReason', () => {
  it.each([
    [new ApiError(413, 'File too large (50 MB at most)'), 'tooLarge'],
    [new ApiError(400, 'Unsupported file type. Supported: csv, docx'), 'unsupported'],
    [new ApiError(400, "'exe' files are not supported. Supported: csv."), 'unsupported'],
    [new ApiError(400, "'a.pdf' is larger than 50 MB."), 'tooLarge'],
    [new ApiError(400, "'a.pdf' has no text NOVA can read (a scanned PDF needs OCR first)."), 'noText'],
    [new ApiError(400, "'a.pdf' could not be read: bad header"), 'unreadable'],
    [new ApiError(409, 'That service is not connected. Sign in from Connections.'), 'notConnected'],
    [new ApiError(404, 'File not found'), 'notFound'],
    [new ApiError(503, 'NOVA API unreachable'), 'offline'],
    [new TypeError('Failed to fetch'), 'offline'],
    [new ApiError(500, 'boom'), 'failed'],
    [new Error('anything'), 'failed'],
  ])('%s -> %s', (err, reason) => {
    expect(failureReason(err)).toBe(reason);
  });

  it('reads a missing files endpoint as NOVA being out of reach, not a missing file', () => {
    expect(searchFailureReason(new ApiError(404, 'Not Found'))).toBe('offline');
    expect(searchFailureReason(new ApiError(409, 'not connected'))).toBe('notConnected');
    expect(searchFailureReason(new ApiError(500, 'boom'))).toBe('failed');
  });
});

describe('documentType', () => {
  it.each([
    [{ name: 'report.pdf', mime: '' }, 'pdf'],
    [{ name: 'Budget', mime: 'application/vnd.google-apps.spreadsheet' }, 'excel'],
    [{ name: 'Plan', mime: 'application/vnd.google-apps.document' }, 'word'],
    [{ name: 'deck.pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }, 'powerpoint'],
    [{ name: 'rows.csv', mime: 'text/csv' }, 'csv'],
    [{ name: 'notes.md', mime: 'text/markdown' }, 'markdown'],
    [{ name: 'notes.txt', mime: 'text/plain' }, 'text'],
    [{ name: 'mystery', mime: null }, 'file'],
  ])('%o -> %s', (item, type) => {
    expect(documentType(item)).toBe(type);
  });
});

describe('uploading', () => {
  const track = (queue: ReturnType<typeof prepareUploads>) => {
    const items = new Map<string, UploadItem>(queue.map((q) => [q.item.id, q.item]));
    const history: string[] = [];
    const added: ProjectDocument[] = [];
    return {
      items,
      history,
      added,
      on: {
        change: (id: string, patch: Partial<UploadItem>) => {
          items.set(id, { ...items.get(id)!, ...patch });
          history.push(`${items.get(id)!.name}:${patch.status}`);
        },
        added: (d: ProjectDocument) => added.push(d),
      },
    };
  };

  it('fails the files NOVA cannot take without sending them', async () => {
    const queue = prepareUploads([file('a.pdf'), file('b.exe'), file('c.pdf', MAX_FILE_BYTES + 1)]);
    expect(queue.map((q) => [q.item.status, q.item.reason])).toEqual([
      ['waiting', undefined],
      ['failed', 'unsupported'],
      ['failed', 'tooLarge'],
    ]);
    expect(new Set(queue.map((q) => q.item.id)).size).toBe(3);

    upload.mockResolvedValue(doc('a.pdf'));
    const t = track(queue);
    await runUploads('p1', queue, t.on);

    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledWith('p1', queue[0].file);
  });

  it('sends several files in order and carries on after one fails', async () => {
    const queue = prepareUploads([file('a.pdf'), file('b.pdf'), file('c.md')]);
    upload
      .mockResolvedValueOnce(doc('a.pdf'))
      .mockRejectedValueOnce(new ApiError(413, 'File too large (50 MB at most)'))
      .mockResolvedValueOnce(doc('c.md'));
    const t = track(queue);

    const created = await runUploads('p1', queue, t.on);

    expect(t.history).toEqual([
      'a.pdf:uploading',
      'a.pdf:done',
      'b.pdf:uploading',
      'b.pdf:failed',
      'c.md:uploading',
      'c.md:done',
    ]);
    expect([...t.items.values()].map((i) => i.reason)).toEqual([undefined, 'tooLarge', undefined]);
    expect(created.map((d) => d.name)).toEqual(['a.pdf', 'c.md']);
    expect(t.added).toEqual(created);
  });
});

describe('createRemoteSearch', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const start = () => {
    const states: RemoteSearchState[] = [];
    const search = createRemoteSearch('google', (s) => states.push(s));
    return { states, search };
  };

  it('lists files at once when asked to', async () => {
    listRemote.mockResolvedValue([remote('Plan')]);
    const { states, search } = start();

    search.searchNow('');
    await vi.runAllTimersAsync();

    expect(listRemote).toHaveBeenCalledWith('google', '', expect.any(AbortSignal));
    expect(states).toEqual([{ status: 'loading' }, { status: 'ready', query: '', files: [remote('Plan')] }]);
  });

  it('waits for a pause in the typing and asks once, for the last text', async () => {
    listRemote.mockResolvedValue([]);
    const { search } = start();

    search.search('b');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS - 50);
    search.search('bu');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS - 50);
    search.search(' budget ');
    expect(listRemote).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);

    expect(listRemote).toHaveBeenCalledTimes(1);
    expect(listRemote).toHaveBeenCalledWith('google', 'budget', expect.any(AbortSignal));
  });

  it('drops the answer to a search that has been replaced', async () => {
    let answerFirst!: (files: RemoteFile[]) => void;
    listRemote
      .mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce([remote('new')]);
    const { states, search } = start();

    search.searchNow('old');
    const firstSignal = listRemote.mock.calls[0][2]!;
    search.searchNow('new');
    await vi.runAllTimersAsync();
    answerFirst([remote('old')]);
    await vi.runAllTimersAsync();

    expect(firstSignal.aborted).toBe(true);
    expect(states.filter((s) => s.status === 'ready')).toEqual([
      { status: 'ready', query: 'new', files: [remote('new')] },
    ]);
  });

  it('says when the service is not connected, and can try the same search again', async () => {
    listRemote.mockRejectedValueOnce(new ApiError(409, 'That service is not connected.'));
    listRemote.mockResolvedValueOnce([remote('Plan')]);
    const { states, search } = start();

    search.searchNow('plan');
    await vi.runAllTimersAsync();
    expect(states.at(-1)).toEqual({ status: 'failed', reason: 'notConnected' });

    search.searchNow();
    await vi.runAllTimersAsync();
    expect(listRemote).toHaveBeenLastCalledWith('google', 'plan', expect.any(AbortSignal));
    expect(states.at(-1)).toMatchObject({ status: 'ready', query: 'plan' });
  });

  it('stays quiet once disposed', async () => {
    listRemote.mockResolvedValue([]);
    const { states, search } = start();

    search.search('x');
    search.dispose();
    await vi.runAllTimersAsync();
    search.searchNow('y');

    expect(listRemote).not.toHaveBeenCalled();
    expect(states).toEqual([{ status: 'loading' }]);
  });
});

describe('showing a long list a few at a time', () => {
  it('adds five per press and stops at the total', async () => {
    const { DOCUMENTS_PER_STEP, nextShown } = await import('../documents');
    expect(DOCUMENTS_PER_STEP).toBe(5);
    expect(nextShown(5, 23)).toBe(10);
    expect(nextShown(20, 23)).toBe(23);
    expect(nextShown(23, 23)).toBe(23);
  });
});

describe('choosing several documents', () => {
  const docs = Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, name: `doc ${i}.pdf` }));

  it('ticks and unticks one at a time, without changing the set it was given', async () => {
    const { toggleSelected } = await import('../documents');
    const empty = new Set<string>();
    const one = toggleSelected(empty, 'd1');
    expect([...one]).toEqual(['d1']);
    expect(empty.size).toBe(0);
    expect([...toggleSelected(toggleSelected(one, 'd2'), 'd1')]).toEqual(['d2']);
  });

  it('selects all documents, not only the five shown, and the box is mixed in between', async () => {
    const { selectAllState, toggleAll } = await import('../documents');
    expect(selectAllState(new Set(), docs)).toBe('none');
    expect(selectAllState(new Set(['d0', 'd11']), docs)).toBe('some');
    const all = toggleAll(new Set(['d0']), docs);
    expect(all.size).toBe(12);
    expect(selectAllState(all, docs)).toBe('all');
    expect(toggleAll(all, docs).size).toBe(0);
    expect(selectAllState(new Set(), [])).toBe('none');
  });

  it('forgets ids that are no longer listed', async () => {
    const { pruneSelection, selectAllState } = await import('../documents');
    const stale = new Set(['d1', 'gone', 'd3']);
    expect([...pruneSelection(stale, docs)]).toEqual(['d1', 'd3']);
    // A vanished id does not make "all" look incomplete, nor count.
    expect(selectAllState(new Set([...docs.map((d) => d.id), 'gone']), docs)).toBe('all');
    expect(pruneSelection(stale, []).size).toBe(0);
  });

  it('previews up to five names in list order, and counts the rest', async () => {
    const { selectionPreview } = await import('../documents');
    const chosen = new Set(['d9', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5']);
    expect(selectionPreview(chosen, docs)).toEqual({
      names: ['doc 0.pdf', 'doc 1.pdf', 'doc 2.pdf', 'doc 3.pdf', 'doc 4.pdf'],
      more: 2,
    });
    expect(selectionPreview(new Set(['d3']), docs)).toEqual({ names: ['doc 3.pdf'], more: 0 });
  });

  it('keeps the pager sensible after a delete', async () => {
    const { shownAfterDelete } = await import('../documents');
    expect(shownAfterDelete(5, 0)).toBe(5);
    expect(shownAfterDelete(15, 12)).toBe(15);
    expect(shownAfterDelete(15, 7)).toBe(10);
    expect(shownAfterDelete(10, 3)).toBe(5);
  });

  it('deletes in parts of 200, and counts a part that failed as failed', async () => {
    const remove = vi.spyOn(api, 'deleteProjectDocuments');
    const { deleteDocuments, MAX_DELETE_PER_REQUEST } = await import('../documents');
    const ids = Array.from({ length: MAX_DELETE_PER_REQUEST + 3 }, (_, i) => `x${i}`);
    remove
      .mockResolvedValueOnce({ deleted: ids.slice(0, 199), failed: ['x199'] })
      .mockRejectedValueOnce(new ApiError(500, 'boom'));

    const result = await deleteDocuments('p1', ids);

    expect(remove).toHaveBeenCalledTimes(2);
    expect(remove.mock.calls[0]).toEqual(['p1', ids.slice(0, 200)]);
    expect(remove.mock.calls[1]).toEqual(['p1', ids.slice(200)]);
    expect(result.deleted).toHaveLength(199);
    expect(result.failed).toEqual(['x199', 'x200', 'x201', 'x202']);
    remove.mockRestore();
  });
});
