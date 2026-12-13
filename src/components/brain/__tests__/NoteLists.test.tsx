import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { LanguageProvider } from '@/lib/i18n';
import type { BrainGraphNode, NoteType } from '@/lib/types';
import { NoteList, SearchResults, TypeLegend } from '../NoteLists';

const render = (node: ReactNode) => renderToStaticMarkup(<LanguageProvider>{node}</LanguageProvider>);

const notes: BrainGraphNode[] = [
  { id: 'memories/Tea.md', title: 'Tea', type: 'memory', project: null },
  { id: 'profile.md', title: 'Profile', type: 'profile', project: null },
];
const types = new Map<string, NoteType>(notes.map((n) => [n.id, n.type]));
const noop = () => {};

describe('TypeLegend', () => {
  const counts = [
    { type: 'profile' as const, count: 1 },
    { type: 'memory' as const, count: 12 },
  ];

  it('names each type with its count, as a pressed toggle while it is shown', () => {
    const html = render(<TypeLegend counts={counts} hidden={new Set()} onToggle={noop} onShowAll={noop} />);
    expect(html).toContain('Memories');
    expect(html).toContain('>12<');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
    expect(html).toContain('var(--cat-violet)');
    expect(html).not.toContain('Show all');
  });

  it('marks a hidden type as not pressed and offers to show all again', () => {
    const html = render(
      <TypeLegend counts={counts} hidden={new Set<NoteType>(['memory'])} onToggle={noop} onShowAll={noop} />,
    );
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(1);
    expect(html).toContain('Show all');
  });

  it('draws nothing when there are no notes', () => {
    expect(render(<TypeLegend counts={[]} hidden={new Set()} onToggle={noop} onShowAll={noop} />)).toBe('');
  });
});

describe('NoteList', () => {
  it('lists each note as a button with its title, type and path, marking the open one', () => {
    const html = render(<NoteList notes={notes} selected="profile.md" onOpen={noop} />);
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).toContain('Tea');
    expect(html).toContain('memories/Tea.md');
    expect(html).toContain('Memory');
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
  });

  it('shows a first page of a long list and offers the rest', () => {
    const many = Array.from({ length: 450 }, (_, i) => ({ ...notes[0], id: `memories/${i}.md`, title: `Note ${i}` }));
    const html = render(<NoteList notes={many} selected={null} onOpen={noop} />);
    expect(html.match(/<li>/g)).toHaveLength(200);
    expect(html).toContain('Show more (250 left)');
  });
});

describe('SearchResults', () => {
  const found = [{ path: 'memories/Tea.md', title: 'Tea', snippet: 'Prefers green tea in the morning', score: 0.9 }];

  it('shows title, path and snippet for what was found, then other notes matching by name, once', () => {
    const html = render(
      <SearchResults query="tea" results={found} searching={false} failed={false} byName={notes} types={types} selected={null} onOpen={noop} />,
    );
    expect(html).toContain('Prefers green tea in the morning');
    expect(html.match(/memories\/Tea\.md/g)).toHaveLength(1);
    expect(html).toContain('profile.md');
    expect(html).toContain('2 notes found');
  });

  it('says it is searching while the answer is on its way', () => {
    const html = render(
      <SearchResults query="tea" results={undefined} searching failed={false} byName={[]} types={types} selected={null} onOpen={noop} />,
    );
    expect(html).toContain('Searching…');
    expect(html).not.toContain('Nothing found');
  });

  it('says so when nothing matches', () => {
    const html = render(
      <SearchResults query="zebra" results={[]} searching={false} failed={false} byName={[]} types={types} selected={null} onOpen={noop} />,
    );
    expect(html).toContain('Nothing found for “zebra”');
  });

  it('falls back to note names when searching inside notes failed', () => {
    const html = render(
      <SearchResults query="tea" results={undefined} searching={false} failed byName={[notes[0]]} types={types} selected={null} onOpen={noop} />,
    );
    expect(html).toContain('only note names were checked');
    expect(html).toContain('memories/Tea.md');
    expect(html).toContain('1 note found');
  });
});
