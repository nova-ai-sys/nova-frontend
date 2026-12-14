import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LanguageProvider } from '@/lib/i18n';
import type { InboxItem } from '@/lib/types';
import { InboxListItem } from '../InboxListItem';

const base: InboxItem = {
  id: 'r1',
  task_id: 't1',
  task_name: 'Morning digest',
  status: 'success',
  started_at: '2026-12-14T08:00:00+01:00',
  finished_at: '2026-12-14T08:00:09+01:00',
  text: '# Digest\n\nYou have **3** new emails.',
  read: false,
};

const now = new Date('2026-12-14T10:00:00+01:00');
const render = (item: InboxItem, selected = false) =>
  renderToStaticMarkup(
    <LanguageProvider>
      <InboxListItem item={item} now={now} selected={selected} onOpen={() => {}} />
    </LanguageProvider>,
  );

describe('InboxListItem', () => {
  it('shows the routine, when it finished and a plain first line', () => {
    const html = render(base);
    expect(html).toContain('Morning digest');
    expect(html).toContain('Digest You have 3 new emails.');
    expect(html).toContain('dateTime="2026-12-14T08:00:09+01:00"');
    expect(html).toMatch(/1 hour ago|hace 1 hora/);
  });

  it('marks an unread result in bold, with a dot and words for screen readers', () => {
    const unread = render(base);
    expect(unread).toContain('font-semibold');
    expect(unread).toContain('bg-accent');
    expect(unread).toMatch(/Unread|Sin leer/);
    const read = render({ ...base, read: true });
    expect(read).not.toContain('font-semibold');
    expect(read).not.toMatch(/Unread|Sin leer/);
  });

  it('says a run failed, and which one is open', () => {
    const html = render({ ...base, status: 'error', text: 'The run took too long.' }, true);
    expect(html).toMatch(/Did not work|No funcionó/);
    expect(html).toContain('aria-current="true"');
  });
});
