import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '@/lib/i18n';
import type { Review } from '@/lib/types';
import { ReviewCard } from '../ReviewCard';

const base: Review = {
  id: 'r1',
  status: 'open',
  summary: 'One note says you live in Madrid, another says Valencia.',
  sources: [
    { path: 'memories/home.md', title: 'Home', excerpt: 'Lives in Madrid' },
    { path: 'profile.md', title: 'Profile', excerpt: 'Lives in Valencia' },
  ],
  comment: null,
  created_at: '2026-12-01T10:00:00+00:00',
  resolved_at: null,
};

const render = (review: Review, busy?: 'resolve' | 'dismiss') =>
  renderToStaticMarkup(
    <LanguageProvider>
      <MemoryRouter>
        <ReviewCard review={review} busy={busy} onResolve={() => {}} onDismiss={() => {}} />
      </MemoryRouter>
    </LanguageProvider>,
  );

describe('ReviewCard', () => {
  it('shows both statements, each with a link to its note', () => {
    const html = render(base);
    expect(html).toContain('One note says you live in Madrid, another says Valencia.');
    expect(html).toContain('Lives in Madrid');
    expect(html).toContain('Lives in Valencia');
    expect(html).toContain('href="/brain?note=memories%2Fhome.md"');
    expect(html).toContain('href="/brain?note=profile.md"');
  });

  it('asks for an answer and says it becomes the final word', () => {
    const html = render(base);
    expect(html).toContain('Which is true?');
    expect(html).toContain('trusts it over both notes');
    expect(html).toContain('Save my answer');
    expect(html).toContain('Not a conflict');
    // Nothing to save until something is written.
    expect(html).toMatch(/<button type="submit"[^>]*disabled/);
  });

  it('labels the answer field', () => {
    const html = render(base);
    const id = /<label for="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toMatch(new RegExp(`<textarea[^>]* id="${id}"`));
  });

  it('shows the answer of a resolved review instead of the form', () => {
    const html = render({ ...base, status: 'resolved', comment: 'Valencia since March', resolved_at: '2026-12-02T09:00:00+00:00' });
    expect(html).toContain('Your answer');
    expect(html).toContain('Valencia since March');
    expect(html).not.toContain('<textarea');
    expect(html).toContain('Answered on 2 Dec 2026');
  });

  it('explains a dismissed review', () => {
    const html = render({ ...base, status: 'dismissed', resolved_at: '2026-12-02T09:00:00+00:00' });
    expect(html).toContain('You said these two notes do not disagree.');
    expect(html).not.toContain('<textarea');
  });

  it('says when NOVA, not the user, closed an item', () => {
    const settled = render({
      ...base,
      status: 'resolved',
      resolved_by: 'nova',
      comment: 'the user — city: Valencia',
      resolved_at: '2026-12-02T10:00:00+00:00',
    });
    expect(settled).toContain('Newer information, kept by NOVA');
    expect(settled).not.toContain('Your answer');
    const setAside = render({ ...base, status: 'dismissed', resolved_by: 'nova', resolved_at: '2026-12-02T10:00:00+00:00' });
    expect(setAside).toContain('NOVA checked again');
    const mine = render({ ...base, status: 'dismissed', resolved_by: 'user', resolved_at: '2026-12-02T10:00:00+00:00' });
    expect(mine).toContain('You said these two notes do not disagree.');
  });
});
