/**
 * `[[wikilinks]]` between brain notes, in the Obsidian style:
 * `[[target]]`, `[[target|label]]`, and `[[target#heading]]`.
 */

export interface Wikilink {
  /** The note the link points at, as written (no `#heading`, no label). */
  target: string;
  /** The text to show. */
  label: string;
  /** Where the whole `[[…]]` sits in the source. */
  start: number;
  end: number;
}

const WIKILINK = /\[\[([^[\]|\n]+?)(?:\|([^[\]\n]+?))?\]\]/g;

/** Prefix of the `href` a wikilink is rewritten to; see `wikilinksToMarkdown`. */
export const WIKILINK_HREF = '#wikilink=';

/** Ranges of the source that are code — fenced blocks and inline spans — where `[[` is literal. */
function codeRanges(text: string): [number, number][] {
  const ranges: [number, number][] = [];
  for (const m of text.matchAll(/(^|\n)(```|~~~)[^\n]*\n[\s\S]*?(\n\2[^\n]*(?=\n|$)|$)|`[^`\n]+`/g)) {
    ranges.push([m.index, m.index + m[0].length]);
  }
  return ranges;
}

export function parseWikilinks(text: string): Wikilink[] {
  const code = codeRanges(text);
  const links: Wikilink[] = [];
  for (const m of text.matchAll(WIKILINK)) {
    const start = m.index;
    if (code.some(([a, b]) => start >= a && start < b)) continue;
    const target = m[1].split('#')[0].trim();
    if (!target) continue;
    links.push({
      target,
      label: (m[2] ?? m[1]).trim(),
      start,
      end: start + m[0].length,
    });
  }
  return links;
}

/**
 * Rewrite each wikilink as an ordinary Markdown link the renderer can draw,
 * pointing at `#wikilink=<target>` so a click can be told apart from a real URL.
 */
export function wikilinksToMarkdown(text: string): string {
  const links = parseWikilinks(text);
  if (links.length === 0) return text;
  let out = '';
  let cursor = 0;
  for (const link of links) {
    const label = link.label.replace(/([\\[\]])/g, '\\$1');
    out += `${text.slice(cursor, link.start)}[${label}](${WIKILINK_HREF}${encodeURIComponent(link.target)})`;
    cursor = link.end;
  }
  return out + text.slice(cursor);
}

/** The target of a rewritten wikilink `href`, or null for any other link. */
export function wikilinkTarget(href: string | undefined): string | null {
  if (!href?.startsWith(WIKILINK_HREF)) return null;
  try {
    return decodeURIComponent(href.slice(WIKILINK_HREF.length));
  } catch {
    return null;
  }
}

/**
 * Find the note a wikilink means among the vault's paths: an exact path, the
 * same path with `.md`, or — as Obsidian does — a note with that file name
 * anywhere in the vault. Case is ignored. Null when nothing matches.
 */
export function resolveWikilink(target: string, paths: string[]): string | null {
  const wanted = target.trim().replace(/^\/+/, '').toLowerCase();
  if (!wanted) return null;
  const withExt = wanted.endsWith('.md') ? wanted : `${wanted}.md`;
  const exact = paths.find((p) => p.toLowerCase() === withExt);
  if (exact) return exact;
  const byName = paths.filter((p) => p.toLowerCase().split('/').pop() === withExt.split('/').pop());
  // Prefer the shortest path: the note nearest the top of the vault.
  return byName.sort((a, b) => a.length - b.length)[0] ?? null;
}
