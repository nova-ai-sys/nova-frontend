import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LanguageProvider } from '@/lib/i18n';
import { AgentFlow } from '@/components/chat/AgentFlowLive';
import { AgentBlob } from '../AgentBlob';

const render = (element: ReactElement) => renderToStaticMarkup(<LanguageProvider>{element}</LanguageProvider>);

describe('AgentBlob', () => {
  it('is a decorative canvas of the size asked for', () => {
    const html = renderToStaticMarkup(<AgentBlob agent="research" state="working" size={48} />);
    expect(html).toMatch(/^<canvas [^>]*><\/canvas>$/);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('data-blob="research"');
    expect(html).toContain('data-blob-state="working"');
    expect(html).toContain('width:48px;height:48px');
  });

  it('defaults to an idle blob', () => {
    expect(renderToStaticMarkup(<AgentBlob agent="unknown" />)).toContain('data-blob-state="idle"');
  });
});

describe('the agents diagram', () => {
  it('shows each agent as its blob, in the mood of its task', () => {
    const html = render(
      <AgentFlow
        plan={[
          { id: 't1', skill: 'web.search', goal: 'Look it up', depends_on: [] },
          { id: 't2', skill: 'calendar.create', goal: 'Book it', depends_on: ['t1'] },
          { id: 't3', skill: 'mystery.skill', goal: 'Something else', depends_on: [] },
        ]}
        taskStates={{ t1: { state: 'completed' }, t2: { state: 'working' }, t3: { state: 'failed' } }}
      />,
    );
    expect(html).not.toContain('data-blob="nova"');
    expect(html).toMatch(/data-blob="research" data-blob-state="happy"/);
    expect(html).toMatch(/data-blob="calendar" data-blob-state="working"/);
    expect(html).toMatch(/data-blob="agent" data-blob-state="thinking"/);
  });
});
