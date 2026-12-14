import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { DriveImport, DriveItem, DrivePlace, ProjectDocument } from '@/lib/types';
import { BrowserFooter, BrowserRow, Breadcrumbs, PlaceList } from '../DriveBrowser';
import { ImportRow, LinkedFolders } from '../DriveImports';
import { DocumentRow } from '../ProjectDocuments';
import { toggleItem } from '../driveState';

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({
    lang: 'en',
    t: (key: string, vars?: Record<string, unknown>) => (vars ? `${key}${JSON.stringify(vars)}` : key),
  }),
}));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ toast: () => {} }) }));

const html = (node: ReactNode) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);

const item = (extra: Partial<DriveItem> = {}): DriveItem => ({
  id: 'f1',
  name: 'plan.pdf',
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

const places: DrivePlace[] = [
  { id: 'my-drive', kind: 'my_drive', name: null },
  { id: 'shared-with-me', kind: 'shared_with_me', name: null },
  { id: 'drive:0A', kind: 'shared_drive', name: 'Ventas' },
];

describe('the places', () => {
  it('lists the fixed places, then the shared drives by name, marking the current one', () => {
    const out = html(<PlaceList places={places} current="drive:0A" onOpen={() => {}} />);
    expect(out).toContain('aria-label="projects.drive.places"');
    expect(out).toContain('projects.drive.place.my_drive');
    expect(out).toContain('projects.drive.sharedDrives');
    expect(out).toMatch(/aria-current="location"[^>]*>.*Ventas/);
    // On a phone the same places are a select.
    expect(out).toContain('aria-label="projects.drive.placeSelect"');
    expect(out).toContain('<optgroup label="projects.drive.sharedDrives"><option value="drive:0A" selected="">Ventas</option>');
  });
});

describe('the breadcrumbs', () => {
  it('lead from the place to the open folder, which is the current page', () => {
    const out = html(<Breadcrumbs placeName="My Drive" trail={[{ id: 'a', name: 'Marketing' }, { id: 'b', name: '2026' }]} onGo={() => {}} />);
    expect(out).toContain('aria-label="projects.drive.breadcrumbs"');
    expect(out.indexOf('My Drive')).toBeLessThan(out.indexOf('Marketing'));
    expect(out).toContain('<span aria-current="page" class="truncate px-1.5 py-0.5 font-medium text-fg">2026</span>');
    expect(out).toContain('<button type="button"');
  });
});

describe('a row', () => {
  it('a folder can be ticked or opened by its name', () => {
    const out = html(<BrowserRow item={item({ name: 'Marketing', folder: true, mime: 'application/vnd.google-apps.folder' })} selected={false} onToggle={() => {}} onOpen={() => {}} />);
    expect(out).toContain('aria-label="projects.drive.selectOf{&quot;name&quot;:&quot;Marketing&quot;}"');
    expect(out).toContain('aria-label="projects.drive.openFolder{&quot;name&quot;:&quot;Marketing&quot;}"');
    expect(out).toContain('projects.drive.folder');
  });

  it('a file shows when it changed and whose it is', () => {
    const out = html(<BrowserRow item={item()} selected onToggle={() => {}} onOpen={() => {}} />);
    expect(out).toContain('projects.drive.modified{&quot;date&quot;:&quot;1 Mar 2026&quot;}');
    expect(out).toContain('Ana');
    expect(out).toContain('checked=""');
    expect(out).not.toContain('projects.drive.openFolder');
  });

  it('a file NOVA cannot read says so and cannot be ticked', () => {
    const out = html(<BrowserRow item={item({ name: 'clip.mp4', mime: 'video/mp4', supported: false })} selected={false} onToggle={() => {}} onOpen={() => {}} />);
    expect(out).toContain('projects.drive.unsupported');
    expect(out).toMatch(/type="checkbox"[^>]*disabled=""/);
  });
});

describe('the footer', () => {
  const footer = (selection: Map<string, DriveItem>) =>
    html(<BrowserFooter selection={selection} starting={false} failed={false} onClear={() => {}} onAdd={() => {}} />);

  it('counts the selection and adds it to the project', () => {
    expect(footer(new Map())).toContain('projects.drive.selectedNone');
    expect(footer(new Map())).toMatch(/<button[^>]*disabled=""[^>]*>projects.drive.add/);
    const two = toggleItem(toggleItem(new Map(), item({ id: 'a' })), item({ id: 'b' }));
    expect(footer(two)).toContain('projects.drive.selected{&quot;n&quot;:2}');
    expect(footer(two)).not.toContain('projects.drive.folderLimit');
  });

  it('warns how much a folder may bring', () => {
    const out = footer(toggleItem(new Map(), item({ folder: true, mime: 'application/vnd.google-apps.folder' })));
    expect(out).toContain('projects.drive.selectedOne');
    expect(out).toContain('projects.drive.folderLimit{&quot;depth&quot;:5,&quot;max&quot;:500}');
  });
});

const job = (extra: Partial<DriveImport> = {}): DriveImport => ({
  id: 'j1',
  project_id: 'p1',
  provider: 'google',
  label: 'Marketing',
  status: 'importing',
  found: 120,
  total: 120,
  done: 37,
  imported: 37,
  updated: 0,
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

describe('an import in the documents', () => {
  it('shows how far it got, the file being read, and can be cancelled', () => {
    const out = html(<ImportRow job={job()} onCancel={() => {}} onDismiss={() => {}} />);
    expect(out).toContain('projects.import.importing{&quot;name&quot;:&quot;Marketing&quot;,&quot;done&quot;:37,&quot;total&quot;:120}');
    expect(out).toContain('role="progressbar"');
    expect(out).toContain('aria-valuenow="37"');
    expect(out).toContain('projects.import.current{&quot;name&quot;:&quot;plan.pdf&quot;}');
    expect(out).toContain('projects.import.cancelOf');
  });

  it('ends with a summary of what it added, skipped and could not read', () => {
    const out = html(
      <ImportRow
        job={job({
          status: 'done',
          imported: 100,
          updated: 1,
          skipped: { video: 12, limit: 3 },
          too_deep: 2,
          failed: 1,
          failures: [{ name: 'secret.pdf', reason: 'access' }],
        })}
        onCancel={() => {}}
        onDismiss={() => {}}
      />,
    );
    expect(out).toContain('projects.import.done');
    expect(out).toContain('projects.import.imported{&quot;n&quot;:100} · projects.import.updatedOne');
    expect(out).toContain('projects.import.skip.video{&quot;n&quot;:12');
    expect(out).toContain('projects.import.skip.limit{&quot;n&quot;:3,&quot;mb&quot;:50,&quot;max&quot;:500}');
    expect(out).toContain('projects.import.tooDeep{&quot;n&quot;:2,&quot;depth&quot;:5}');
    expect(out).toContain('projects.import.fail.access');
    expect(out).toContain('secret.pdf');
    expect(out).not.toContain('progressbar');
    expect(out).not.toContain('projects.import.cancelOf');
    expect(out).toContain('projects.import.dismissOf');
  });

  it('a lost connection points to Connections', () => {
    const out = html(<ImportRow job={job({ status: 'failed', error: 'not_connected', imported: 0 })} onCancel={() => {}} onDismiss={() => {}} />);
    expect(out).toContain('projects.import.error.not_connected');
    expect(out).toContain('href="/connections"');
  });
});

describe('linked folders', () => {
  it('can be synced again or unlinked', () => {
    const out = html(
      <LinkedFolders
        folders={[{ id: 'f', provider: 'google', name: 'Marketing', drive_id: null, linked_at: '2026-03-01T10:00:00Z', last_synced_at: '2026-03-02T10:00:00Z' }]}
        busy={false}
        onSync={() => {}}
        onUnlink={() => {}}
      />,
    );
    expect(out).toContain('projects.import.syncOf{&quot;name&quot;:&quot;Marketing&quot;}');
    expect(out).toContain('projects.import.unlinkOf');
    expect(out).toContain('projects.import.lastSynced{&quot;date&quot;:&quot;2 Mar 2026&quot;}');
  });
});

describe('a document from a Drive folder', () => {
  it('says where in Drive it came from', () => {
    const doc: ProjectDocument = {
      id: 'd', project_id: 'p1', name: 'plan.md', kind: 'drive', mime: '', size: 10, chunks: 1,
      note_path: 'projects/x/documents/plan.md', source_url: null, source_path: 'Marketing › 2026', status: 'ready',
      added_at: '2026-03-01T10:00:00Z',
    };
    const out = html(<DocumentRow document={doc} onRemove={() => {}} />);
    expect(out).toContain('projects.docs.origin{&quot;origin&quot;:&quot;projects.docs.kind.drive › Marketing › 2026&quot;}');
  });
});
