import { describe, expect, it } from 'vitest';
import { parseWikilinks, resolveWikilink, wikilinkTarget, wikilinksToMarkdown } from '../wikilinks';

describe('parseWikilinks', () => {
  it('reads plain, labelled and heading links', () => {
    const links = parseWikilinks('See [[profile]], [[projects/tax/plan|the plan]] and [[notes/a#Section]].');
    expect(links.map(({ target, label }) => ({ target, label }))).toEqual([
      { target: 'profile', label: 'profile' },
      { target: 'projects/tax/plan', label: 'the plan' },
      { target: 'notes/a', label: 'notes/a#Section' },
    ]);
  });

  it('reports where each link sits', () => {
    const text = 'a [[b]] c';
    const [link] = parseWikilinks(text);
    expect(text.slice(link.start, link.end)).toBe('[[b]]');
  });

  it('leaves code alone', () => {
    expect(parseWikilinks('`[[not]]` and\n```\n[[nor this]]\n```\nbut [[this]]').map((l) => l.target)).toEqual(['this']);
  });

  it('ignores empty and unclosed links', () => {
    expect(parseWikilinks('[[]] [[ ]] [[open')).toEqual([]);
  });
});

describe('wikilinksToMarkdown', () => {
  it('rewrites links and round-trips the target', () => {
    const md = wikilinksToMarkdown('Fact ([[conversations/2026-01-02 chat|source]])');
    expect(md).toBe('Fact ([source](#wikilink=conversations%2F2026-01-02%20chat))');
    expect(wikilinkTarget('#wikilink=conversations%2F2026-01-02%20chat')).toBe('conversations/2026-01-02 chat');
  });

  it('returns text without links unchanged', () => {
    expect(wikilinksToMarkdown('plain [link](https://example.org)')).toBe('plain [link](https://example.org)');
  });

  it('does not mistake an ordinary link for a wikilink', () => {
    expect(wikilinkTarget('https://example.org')).toBeNull();
    expect(wikilinkTarget(undefined)).toBeNull();
  });
});

describe('resolveWikilink', () => {
  const paths = ['profile.md', 'memories/Coffee.md', 'projects/tax/notes/coffee.md', 'context/work.md'];

  it.each([
    ['profile', 'profile.md'],
    ['profile.md', 'profile.md'],
    ['context/work', 'context/work.md'],
    ['Work', 'context/work.md'],
    ['coffee', 'memories/Coffee.md'],
    ['projects/tax/notes/coffee', 'projects/tax/notes/coffee.md'],
  ])('%s -> %s', (target, path) => expect(resolveWikilink(target, paths)).toBe(path));

  it('is null when no note matches', () => {
    expect(resolveWikilink('nowhere', paths)).toBeNull();
    expect(resolveWikilink('  ', paths)).toBeNull();
  });
});
