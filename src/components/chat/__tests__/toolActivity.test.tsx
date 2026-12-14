import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/lib/i18n';
import { ChatMessage } from '../ChatMessage';
import { ToolActivityLive, ToolSummary } from '../ToolActivity';

/** Renders in the language the provider picks from the (stubbed) browser. */
const render = (element: ReactElement, language = 'es-ES') => {
  vi.stubGlobal('navigator', { language });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  return renderToStaticMarkup(<LanguageProvider>{element}</LanguageProvider>);
};

afterEach(() => vi.unstubAllGlobals());

const RAW = /google_list_calendar_events|web_search|rag_search|google list|web search\b/;

describe('the live tool line', () => {
  it('shows the step NOVA is on, shimmering, never its identifier', () => {
    const html = render(
      <ToolActivityLive
        tools={[
          { name: 'web_search', result: 'x', done: true },
          { name: 'google_list_calendar_events', result: '' },
        ]}
      />,
    );
    expect(html).toContain('data-tool-live');
    expect(html).toContain('tool-shimmer');
    expect(html).toContain('Consultando tu Google Calendar…');
    expect(html).not.toContain('Buscando en internet');
    expect(html).not.toMatch(RAW);
  });

  it('reads in English too', () => {
    expect(render(<ToolActivityLive tools={[{ name: 'rag_search', result: '' }]} />, 'en-GB')).toContain(
      'Searching your brain…',
    );
  });

  it('becomes the summary once nothing is running', () => {
    const html = render(<ToolActivityLive tools={[{ name: 'web_search', result: 'ok', done: true }]} />);
    expect(html).not.toContain('data-tool-live');
    expect(html).toContain('data-tool-summary');
    expect(html).toContain('Ha usado la búsqueda web');
  });

  it('is empty before any tool runs', () => {
    expect(render(<ToolActivityLive tools={[]} />)).toBe('');
  });
});

describe('the tool summary', () => {
  const tools = [
    { name: 'google_list_calendar_events', result: '[{"id": 1}]' },
    { name: 'web_search', result: 'Results for…' },
    { name: 'web_search', result: 'More results' },
  ];

  it('is folded, groups by service and lists the steps in plain words', () => {
    const html = render(<ToolSummary tools={tools} />);
    expect(html).toContain('<details');
    expect(html).not.toContain('<details open');
    expect(html).toContain('Ha usado Google Calendar y la búsqueda web');
    expect(html).toContain('Ha consultado tus eventos de Google Calendar');
    expect(html).toContain('Ha buscado en internet');
    expect(html).toContain('2 veces');
    expect(html).not.toMatch(RAW);
    expect(html).not.toContain('{&quot;id');
  });

  it('reads in English', () => {
    expect(render(<ToolSummary tools={tools} />, 'en-GB')).toContain('Used Google Calendar and web search');
  });

  it('sits between the reasoning and the answer of a reply from history', () => {
    const html = render(
      <ChatMessage
        id="m1"
        role="assistant"
        content="Tienes **dos** reuniones."
        tools_used={tools}
        token_usage={null}
        reasoning="Look at the calendar."
      />,
    );
    const reasoning = html.indexOf('data-reasoning');
    const summary = html.indexOf('data-tool-summary');
    const answer = html.indexOf('markdown-body');
    expect(reasoning).toBeGreaterThan(-1);
    expect(summary).toBeGreaterThan(reasoning);
    expect(answer).toBeGreaterThan(summary);
    expect(html).not.toMatch(RAW);
  });

  it('is absent when no tool ran', () => {
    const html = render(<ChatMessage id="m2" role="assistant" content="Hola" tools_used={[]} token_usage={null} />);
    expect(html).not.toContain('data-tool-summary');
  });
});
