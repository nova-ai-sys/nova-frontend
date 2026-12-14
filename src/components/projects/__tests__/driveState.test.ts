import { describe, expect, it } from 'vitest';
import type { DriveImport, DriveItem } from '@/lib/types';
import {
  START,
  appendPage,
  canCancel,
  changedDocuments,
  currentFolder,
  failureGroups,
  formatDay,
  goToCrumb,
  importLabel,
  isRunning,
  listKey,
  mergeImport,
  openFolder,
  openPlace,
  originOf,
  pageSelectState,
  placeName,
  progressPercent,
  selectable,
  selectionCounts,
  skippedReasons,
  toggleItem,
  togglePage,
} from '../driveState';

const item = (id: string, extra: Partial<DriveItem> = {}): DriveItem => ({
  id,
  name: `${id}.pdf`,
  mime: 'application/pdf',
  folder: false,
  supported: true,
  modified: '2026-03-01T10:00:00.000Z',
  size: 10,
  owner: 'Ana',
  icon_link: null,
  url: null,
  drive_id: null,
  shortcut: false,
  ...extra,
});
const folder = (id: string) => item(id, { name: id, mime: 'application/vnd.google-apps.folder', folder: true, size: null });
const video = (id: string) => item(id, { name: `${id}.mp4`, mime: 'video/mp4', supported: false });

const job = (extra: Partial<DriveImport> = {}): DriveImport => ({
  id: 'j1',
  project_id: 'p1',
  provider: 'google',
  label: 'Marketing',
  status: 'importing',
  found: 120,
  total: 120,
  done: 37,
  imported: 30,
  updated: 2,
  skipped: {},
  skipped_total: 0,
  failed: 0,
  failures: [],
  current: 'plan.pdf',
  capped: false,
  too_deep: 0,
  limits: { max_depth: 5, max_files: 500 },
  folders: [],
  error: null,
  started_at: '2026-03-01T10:00:00Z',
  finished_at: null,
  ...extra,
});

describe('where the browser is', () => {
  it('opens folders into a trail and goes back by breadcrumb', () => {
    const a = openFolder(START, { id: 'f1', name: 'Marketing' });
    const b = openFolder(a, { id: 'f2', name: '2026' });
    expect(currentFolder(START)).toBeNull();
    expect(currentFolder(b)).toBe('f2');
    expect(b.trail.map((c) => c.name)).toEqual(['Marketing', '2026']);
    expect(goToCrumb(b, 0)).toEqual({ place: 'my-drive', trail: [{ id: 'f1', name: 'Marketing' }] });
    expect(goToCrumb(b, -1)).toEqual({ place: 'my-drive', trail: [] });
    expect(openPlace('drive:0Ab')).toEqual({ place: 'drive:0Ab', trail: [] });
  });

  it('names a list by place, folder and search', () => {
    const a = openFolder(openPlace('drive:x'), { id: 'f1', name: 'M' });
    expect(listKey(a, ' plan ')).toBe('drive:x/f1?plan');
    expect(listKey(START, '')).not.toBe(listKey(a, ''));
  });

  it('names the fixed places itself and a shared drive by its name', () => {
    const t = (key: string) => key;
    expect(placeName({ id: 'my-drive', kind: 'my_drive', name: null }, t)).toBe('projects.drive.place.my_drive');
    expect(placeName({ id: 'drive:1', kind: 'shared_drive', name: 'Ventas' }, t)).toBe('Ventas');
    expect(placeName({ id: 'drive:1', kind: 'shared_drive', name: '' }, t)).toBe('projects.drive.place.sharedDrive');
  });

  it('adds the next page without repeating an item', () => {
    expect(appendPage([item('a'), item('b')], [item('b'), item('c')]).map((i) => i.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('ticking files and folders', () => {
  it('ticks folders and readable files, never what NOVA cannot read', () => {
    expect(selectable(folder('f'))).toBe(true);
    expect(selectable(video('v'))).toBe(false);
    let selection = toggleItem(new Map(), folder('f'));
    selection = toggleItem(selection, video('v'));
    selection = toggleItem(selection, item('a'));
    expect([...selection.keys()]).toEqual(['f', 'a']);
    expect(selectionCounts(selection)).toEqual({ total: 2, folders: 1, files: 1 });
    expect([...toggleItem(selection, item('a')).keys()]).toEqual(['f']);
  });

  it('selects a whole page, keeps what was ticked elsewhere, and unticks the page again', () => {
    const page = [folder('f'), item('a'), video('v')];
    const elsewhere = toggleItem(new Map(), item('z'));
    expect(pageSelectState(elsewhere, page)).toBe('none');
    const all = togglePage(elsewhere, page);
    expect([...all.keys()].sort()).toEqual(['a', 'f', 'z']);
    expect(pageSelectState(all, page)).toBe('all');
    expect(pageSelectState(toggleItem(all, item('a')), page)).toBe('some');
    expect([...togglePage(all, page).keys()]).toEqual(['z']);
  });

  it('names an import after the one thing chosen', () => {
    expect(importLabel(toggleItem(new Map(), folder('Marketing')))).toBe('Marketing');
    expect(importLabel(toggleItem(toggleItem(new Map(), folder('A')), item('b')))).toBeUndefined();
  });
});

describe('imports', () => {
  it('knows which states are running and which can still be cancelled', () => {
    expect(isRunning(job({ status: 'saving' }))).toBe(true);
    expect(canCancel(job({ status: 'saving' }))).toBe(false);
    expect(canCancel(job({ status: 'listing' }))).toBe(true);
    expect(isRunning(job({ status: 'done' }))).toBe(false);
  });

  it('merges updates, ignoring one that is older than what is shown', () => {
    const shown = [job({ done: 40 })];
    expect(mergeImport(shown, job({ done: 37 }))[0].done).toBe(40);
    expect(mergeImport(shown, job({ done: 41 }))[0].done).toBe(41);
    const finished = mergeImport(shown, job({ status: 'done', done: 120 }));
    expect(mergeImport(finished, job({ done: 50 }))[0].status).toBe('done');
    expect(mergeImport(shown, job({ id: 'j2' })).map((j) => j.id)).toEqual(['j2', 'j1']);
  });

  it('measures progress once there is a total', () => {
    expect(progressPercent(job())).toBe(31);
    expect(progressPercent(job({ status: 'listing' }))).toBeNull();
    expect(progressPercent(job({ total: 0 }))).toBeNull();
  });

  it('lists the reasons for skipping, and groups failures', () => {
    const ended = job({
      status: 'done',
      skipped: { video: 12, unchanged: 3, limit: 0 },
      failures: [
        { name: 'a.pdf', reason: 'access' },
        { name: 'b.pdf', reason: 'access' },
        { name: 'c.pdf', reason: 'service' },
      ],
    });
    expect(skippedReasons(ended)).toEqual([
      { reason: 'unchanged', n: 3 },
      { reason: 'video', n: 12 },
    ]);
    expect(failureGroups(ended, 1)).toEqual([
      { reason: 'access', n: 2, names: ['a.pdf'] },
      { reason: 'service', n: 1, names: ['c.pdf'] },
    ]);
    expect(changedDocuments(ended)).toBe(true);
    expect(changedDocuments(job({ imported: 0, updated: 0 }))).toBe(false);
  });

  it('says where a document came from', () => {
    expect(originOf({ kind: 'drive', source_path: 'Marketing › 2026' }, 'Google Drive')).toBe('Google Drive › Marketing › 2026');
    expect(originOf({ kind: 'drive', source_path: null }, 'Google Drive')).toBeNull();
  });

  it('writes a day in the interface language', () => {
    expect(formatDay('2026-03-01T10:00:00Z', 'en')).toBe('1 Mar 2026');
    expect(formatDay('2026-03-01T10:00:00Z', 'es')).toMatch(/1 mar 2026/);
    expect(formatDay('nonsense', 'en')).toBeNull();
  });
});
