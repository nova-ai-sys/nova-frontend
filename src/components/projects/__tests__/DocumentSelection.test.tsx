import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { ProjectDocument } from '@/lib/types';
import { BulkRemoveDialog, DocumentRow, SelectionBar } from '../ProjectDocuments';

// Keys with their values, so a test can read both what is said and with which numbers.
vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({
    lang: 'en',
    t: (key: string, vars?: Record<string, unknown>) => (vars ? `${key}${JSON.stringify(vars)}` : key),
  }),
}));

const doc: ProjectDocument = {
  id: 'doc-1',
  project_id: 'p1',
  name: 'plan.pdf',
  kind: 'upload',
  mime: '',
  size: 2048,
  chunks: 3,
  note_path: 'projects/garden/documents/plan.md',
  source_url: null,
  status: 'ready',
  added_at: '2026-01-02T10:00:00Z',
};

const bar = (count: number, state: 'none' | 'some' | 'all', total = 23) =>
  renderToStaticMarkup(
    <SelectionBar total={total} count={count} state={state} onToggleAll={() => {}} onRemove={() => {}} onCancel={() => {}} />,
  );

const row = (selected: boolean, selecting: boolean) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <DocumentRow document={doc} selected={selected} selecting={selecting} onToggle={() => {}} onRemove={() => {}} />
    </MemoryRouter>,
  );

describe('the selection bar', () => {
  it('offers to select every document of the project, saying how many', () => {
    const html = bar(0, 'none');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('aria-label="projects.docs.selectAll{&quot;n&quot;:23}"');
    expect(html).toContain('data-state="unchecked"');
    expect(html).not.toContain('projects.docs.remove');
    expect(html).not.toContain('common.cancel');
  });

  it('says "the document" when there is only one', () => {
    expect(bar(0, 'none', 1)).toContain('projects.docs.selectAllOne');
  });

  it('counts the selection and offers remove and cancel', () => {
    const html = bar(3, 'some');
    expect(html).toContain('projects.docs.selected{&quot;n&quot;:3}');
    expect(html).toContain('data-state="indeterminate"');
    expect(html).toContain('aria-label="projects.docs.removeSelected"');
    expect(html).toContain('common.cancel');
    expect(html).toContain('aria-live="polite"');
    expect(bar(1, 'some')).toContain('projects.docs.selectedOne');
  });

  it('shows the box ticked when all are selected', () => {
    const html = bar(23, 'all');
    expect(html).toContain('data-state="checked"');
    expect(html).toMatch(/checked=""/);
  });
});

describe('a document row', () => {
  it('has a labelled tick box, hidden until hover or focus, but always there on touch and small screens', () => {
    const html = row(false, false);
    expect(html).toContain('aria-label="projects.docs.selectOf{&quot;name&quot;:&quot;plan.pdf&quot;}"');
    expect(html).toContain('group-hover:opacity-100');
    expect(html).toContain('max-sm:opacity-100');
    expect(html).toContain('[@media(hover:none)]:opacity-100');
    expect(html).not.toContain('bg-accent-soft');
  });

  it('shows every tick box once choosing has started, and marks a chosen row', () => {
    const html = row(true, true);
    expect(html).not.toContain('group-hover:opacity-100');
    expect(html).toContain('bg-accent-soft');
    expect(html).toContain('data-state="checked"');
  });
});

describe('the confirmation for several documents', () => {
  const dialog = (count: number, preview: { names: string[]; more: number }) =>
    BulkRemoveDialog({ open: true, busy: false, count, preview, onClose: () => {}, onConfirm: () => {} }) as ReactElement<{
      open: boolean;
      title: string;
      confirmLabel: string;
      danger: boolean;
      children: ReactNode;
    }>;

  it('names the count, lists the names, counts the rest and says what happens to the notes', () => {
    const { props } = dialog(8, { names: ['a', 'b', 'c', 'd', 'e'], more: 3 });
    expect(props.open).toBe(true);
    expect(props.danger).toBe(true);
    expect(props.title).toBe('projects.docs.removeManyTitle{"n":8}');
    expect(props.confirmLabel).toBe('projects.docs.removeManyConfirm{"n":8}');
    const body = renderToStaticMarkup(<>{props.children}</>);
    expect(body.match(/<li/g)).toHaveLength(6);
    expect(body).toContain('projects.docs.removeManyMore{&quot;n&quot;:3}');
    expect(body).toContain('projects.docs.removeManyBody');
  });

  it('asks about one document by its name, as the single remove does', () => {
    const { props } = dialog(1, { names: ['plan.pdf'], more: 0 });
    expect(props.title).toBe('projects.docs.removeTitle{"name":"plan.pdf"}');
    const body = renderToStaticMarkup(<>{props.children}</>);
    expect(body).not.toContain('<li');
    expect(body).toContain('projects.docs.removeBody');
  });

  it('stays closed when nothing is selected', () => {
    expect(dialog(0, { names: [], more: 0 }).props.open).toBe(false);
  });
});
