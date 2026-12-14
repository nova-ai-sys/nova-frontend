import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/lib/api';
import { ApiError } from '@/lib/api';
import type { WorkspaceProject } from '@/lib/projects';
import type { ProjectDocument } from '@/lib/types';
import { ProjectDocuments } from '../ProjectDocuments';
import type { UploadItem } from '../documents';
import { find, findAll, named, render, resetHooks, settle, textOf } from './hookHarness';

vi.mock('react', async (original) => (await import('./hookHarness')).mockReact(await original<typeof import('react')>()));
vi.mock('@/lib/i18n', () => ({ useI18n: () => ({ lang: 'en', t: (key: string) => key }) }));

const toast = vi.fn();
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ toast }) }));

const refreshProjects = vi.fn();
vi.mock('@/state/workspace', () => ({ useWorkspace: () => ({ refreshProjects }) }));

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  listProjectDocuments: vi.fn(),
  uploadProjectDocument: vi.fn(),
  deleteProjectDocument: vi.fn(),
  deleteProjectDocuments: vi.fn(),
  listDriveImports: vi.fn(async () => []),
  listLinkedFolders: vi.fn(async () => []),
}));

const list = vi.mocked(api.listProjectDocuments);
const upload = vi.mocked(api.uploadProjectDocument);
const remove = vi.mocked(api.deleteProjectDocument);
const removeMany = vi.mocked(api.deleteProjectDocuments);

const project = { id: 'p1', name: 'Garden' } as WorkspaceProject;
const doc = (name: string, extra: Partial<ProjectDocument> = {}): ProjectDocument => ({
  id: `doc-${name}`,
  project_id: 'p1',
  name,
  kind: 'upload',
  mime: '',
  size: 2048,
  chunks: 3,
  note_path: `projects/garden/documents/${name}.md`,
  source_url: null,
  status: 'ready',
  added_at: '2026-01-02T10:00:00Z',
  ...extra,
});
const file = (name: string, size = 10) => ({ name, size }) as File;

type Props = Record<string, never>;

describe('ProjectDocuments', () => {
  const screen = () => {
    const outer = ProjectDocuments({ project }) as ReactElement<{ projectId: string }>;
    const Inner = outer.type as (props: { projectId: string }) => ReactElement;
    const tree = render(() => Inner(outer.props));
    return {
      tree,
      names: (name: string) => findAll(tree, named(name)),
      rows: () => findAll(tree, named('DocumentRow')).map((el) => (el.props as unknown as { document: ProjectDocument }).document.name),
      uploads: () => findAll(tree, named('UploadRow')).map((el) => (el.props as unknown as { upload: UploadItem }).upload),
      button: (label: string) =>
        find(tree, (el) => named('Button')(el) && textOf(el).includes(label)).props as unknown as { onClick: () => void },
    };
  };

  beforeEach(() => {
    resetHooks();
    vi.clearAllMocks();
    refreshProjects.mockResolvedValue(undefined);
    list.mockResolvedValue([]);
  });

  it('explains why a project kept in this browser has no documents, and asks the API nothing', () => {
    const tree = ProjectDocuments({ project: { ...project, local: true } });

    expect(textOf(tree)).toContain('projects.docs.localProject');
    expect(list).not.toHaveBeenCalled();
  });

  it('shows a spinner, then the empty state with the ways to add a document', async () => {
    const loading = screen();
    expect(loading.names('Spinner')).toHaveLength(1);
    expect(loading.names('input')).toHaveLength(0);

    await settle();
    const ready = screen();

    expect(list).toHaveBeenCalledWith('p1');
    expect(textOf(ready.names('EmptyState'))).toContain('projects.docs.emptyHint');
    const text = textOf(ready.tree);
    for (const key of ['projects.docs.choose', 'projects.docs.fromDrive', 'projects.docs.fromOneDrive', 'projects.docs.accepted']) {
      expect(text).toContain(key);
    }
    // Said once: NOVA keeps the text, not the file.
    expect(text.split('projects.docs.textOnly')).toHaveLength(2);
  });

  it('lists the documents of the project', async () => {
    list.mockResolvedValue([doc('plan.pdf'), doc('costs.xlsx')]);
    screen();
    await settle();

    expect(screen().rows()).toEqual(['plan.pdf', 'costs.xlsx']);
  });

  it('says so when NOVA is out of reach, and tries again on request', async () => {
    list.mockRejectedValueOnce(new ApiError(503, 'NOVA API unreachable'));
    screen();
    await settle();

    const down = screen();
    expect(textOf(down.names('EmptyState')[0].props.title)).toBe('projects.docs.unavailable');
    expect(down.names('input')).toHaveLength(0);

    list.mockResolvedValue([doc('plan.pdf')]);
    down.button('common.retry').onClick();
    screen();
    await settle();

    expect(screen().rows()).toEqual(['plan.pdf']);
  });

  it('shows an error with a retry when the list fails for another reason', async () => {
    list.mockRejectedValueOnce(new ApiError(500, 'boom'));
    screen();
    await settle();

    const failed = screen();
    expect(textOf(failed.names('Notice'))).toContain('projects.docs.loadError');
    expect(failed.button('common.retry')).toBeTruthy();
  });

  it('uploads the chosen files and reports on each one', async () => {
    upload.mockResolvedValueOnce(doc('new.pdf'));
    screen();
    await settle();

    const input = find(screen().tree, named('input')).props as unknown as {
      multiple: boolean;
      accept: string;
      onChange: (e: { target: { files: File[]; value: string } }) => void;
    };
    expect(input.multiple).toBe(true);
    expect(input.accept).toContain('.docx');
    input.onChange({ target: { files: [file('new.pdf'), file('photo.png')], value: 'x' } });
    await settle();

    const after = screen();
    expect(upload).toHaveBeenCalledTimes(1);
    expect(after.uploads().map((u) => [u.name, u.status, u.reason])).toEqual([
      ['new.pdf', 'done', undefined],
      ['photo.png', 'failed', 'unsupported'],
    ]);
    expect(after.rows()).toEqual(['new.pdf']);
    expect(refreshProjects).toHaveBeenCalled();
  });

  it('uploads files dropped on the page', async () => {
    upload.mockResolvedValueOnce(doc('dropped.md'));
    screen();
    await settle();

    const zone = find(screen().tree, (el) => typeof el.props.onDrop === 'function').props as unknown as {
      onDrop: (e: unknown) => void;
    };
    zone.onDrop({ preventDefault: vi.fn(), dataTransfer: { types: ['Files'], files: [file('dropped.md')] } });
    await settle();

    expect(upload).toHaveBeenCalledWith('p1', expect.objectContaining({ name: 'dropped.md' }));
    expect(screen().rows()).toEqual(['dropped.md']);
  });

  it('removes a document only after the user confirms', async () => {
    list.mockResolvedValue([doc('plan.pdf'), doc('costs.xlsx')]);
    remove.mockResolvedValue({ deleted: true });
    screen();
    await settle();

    const row = find(screen().tree, named('DocumentRow')).props as unknown as { onRemove: () => void };
    row.onRemove();
    const asking = find(screen().tree, named('ConfirmDialog')).props as unknown as {
      open: boolean;
      danger: boolean;
      onConfirm: () => Promise<void>;
    };
    expect(asking.open).toBe(true);
    expect(asking.danger).toBe(true);
    expect(remove).not.toHaveBeenCalled();

    await asking.onConfirm();

    expect(remove).toHaveBeenCalledWith('p1', 'doc-plan.pdf');
    const after = screen();
    expect(after.rows()).toEqual(['costs.xlsx']);
    expect((find(after.tree, named('ConfirmDialog')).props as Props).open).toBe(false);
  });

  it('keeps the document and says so when it could not be removed', async () => {
    list.mockResolvedValue([doc('plan.pdf')]);
    remove.mockRejectedValue(new ApiError(500, 'boom'));
    screen();
    await settle();

    (find(screen().tree, named('DocumentRow')).props as unknown as { onRemove: () => void }).onRemove();
    await (find(screen().tree, named('ConfirmDialog')).props as unknown as { onConfirm: () => Promise<void> }).onConfirm();

    expect(toast).toHaveBeenCalledWith('projects.docs.removeError', 'error');
    expect(screen().rows()).toEqual(['plan.pdf']);
  });

  it('opens the picker for the drive the user chose', async () => {
    screen();
    await settle();

    expect((find(screen().tree, named('RemoteFilePicker')).props as Props).provider).toBeNull();
    screen().button('projects.docs.fromOneDrive').onClick();

    const picker = find(screen().tree, named('RemoteFilePicker')).props as unknown as { provider: string; projectId: string };
    expect(picker).toMatchObject({ provider: 'microsoft', projectId: 'p1' });
  });

  describe('choosing several documents', () => {
    type RowProps = { document: ProjectDocument; selected: boolean; selecting: boolean; onToggle: () => void };
    type BarProps = { total: number; count: number; state: string; onToggleAll: () => void; onRemove: () => void; onCancel: () => void };
    type DialogProps = { open: boolean; count: number; preview: { names: string[]; more: number }; onConfirm: () => Promise<void> };
    const twelve = Array.from({ length: 12 }, (_, i) => doc(`d${i}.pdf`));
    const view = () => {
      const s = screen();
      return {
        ...s,
        rowProps: () => findAll(s.tree, named('DocumentRow')).map((el) => el.props as unknown as RowProps),
        bar: () => find(s.tree, named('SelectionBar')).props as unknown as BarProps,
        dialog: () => find(s.tree, named('BulkRemoveDialog')).props as unknown as DialogProps,
      };
    };

    it('ticks rows one by one, and "select all" takes every document, not only the five shown', async () => {
      list.mockResolvedValue(twelve);
      screen();
      await settle();

      const first = view();
      expect(first.rowProps()).toHaveLength(5);
      expect(first.bar()).toMatchObject({ total: 12, count: 0, state: 'none' });
      first.rowProps()[1].onToggle();
      view().rowProps()[3].onToggle();

      const some = view();
      expect(some.bar()).toMatchObject({ count: 2, state: 'some' });
      expect(some.rowProps().map((r) => r.selected)).toEqual([false, true, false, true, false]);
      expect(some.rowProps().every((r) => r.selecting)).toBe(true);

      some.bar().onToggleAll();
      expect(view().bar()).toMatchObject({ count: 12, state: 'all' });
      view().bar().onToggleAll();
      expect(view().bar()).toMatchObject({ count: 0, state: 'none' });

      view().rowProps()[0].onToggle();
      view().bar().onCancel();
      expect(view().bar().count).toBe(0);
    });

    it('removes the selection after confirming, in one request, then refreshes the list', async () => {
      list.mockResolvedValue(twelve);
      screen();
      await settle();

      view().bar().onToggleAll();
      view().bar().onRemove();
      const asking = view().dialog();
      expect(asking).toMatchObject({ open: true, count: 12, preview: { more: 7 } });
      expect(asking.preview.names).toEqual(['d0.pdf', 'd1.pdf', 'd2.pdf', 'd3.pdf', 'd4.pdf']);
      expect(removeMany).not.toHaveBeenCalled();

      removeMany.mockResolvedValue({ deleted: twelve.map((d) => d.id), failed: [] });
      list.mockResolvedValue([]);
      await asking.onConfirm();
      screen();
      await settle();

      expect(removeMany).toHaveBeenCalledWith('p1', twelve.map((d) => d.id));
      expect(remove).not.toHaveBeenCalled();
      expect(list).toHaveBeenCalledTimes(2);
      expect(toast).toHaveBeenCalledWith('projects.docs.removedMany', 'success');
      expect(refreshProjects).toHaveBeenCalled();
      const after = screen();
      expect(after.rows()).toEqual([]);
      expect(textOf(after.names('EmptyState'))).toContain('projects.docs.emptyHint');
    });

    it('keeps what could not be removed listed and ticked, and says so', async () => {
      list.mockResolvedValue(twelve.slice(0, 3));
      screen();
      await settle();

      view().rowProps()[0].onToggle();
      view().rowProps()[2].onToggle();
      view().bar().onRemove();
      removeMany.mockResolvedValue({ deleted: ['doc-d0.pdf'], failed: ['doc-d2.pdf'] });
      list.mockResolvedValue(twelve.slice(1, 3));
      await view().dialog().onConfirm();
      screen();
      await settle();

      expect(toast).toHaveBeenCalledWith('projects.docs.removedPartly', 'warning');
      const after = view();
      expect(after.rows()).toEqual(['d1.pdf', 'd2.pdf']);
      expect(after.rowProps().map((r) => r.selected)).toEqual([false, true]);
      expect(after.dialog().open).toBe(false);
    });

    it('drops a ticked document from the count once it is removed on its own', async () => {
      list.mockResolvedValue(twelve.slice(0, 3));
      remove.mockResolvedValue({ deleted: true });
      screen();
      await settle();

      view().rowProps()[0].onToggle();
      (find(screen().tree, named('DocumentRow')).props as unknown as { onRemove: () => void }).onRemove();
      await (find(screen().tree, named('ConfirmDialog')).props as unknown as { onConfirm: () => Promise<void> }).onConfirm();

      expect(view().bar()).toMatchObject({ total: 2, count: 0, state: 'none' });
    });
  });
});
