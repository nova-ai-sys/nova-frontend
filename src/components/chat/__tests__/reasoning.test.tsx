import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LanguageProvider } from '@/lib/i18n';
import { ChatMessage } from '../ChatMessage';
import { ReasoningBlock } from '../ReasoningBlock';

const render = (element: ReactElement) => renderToStaticMarkup(<LanguageProvider>{element}</LanguageProvider>);

describe('the reasoning block', () => {
  it('is folded by default, above the reply and outside the Markdown answer', () => {
    const html = render(
      <ChatMessage
        id="m1"
        role="assistant"
        content="**¡Hola!**"
        tools_used={[]}
        token_usage={null}
        reasoning="The user greets me."
        reasoning_seconds={2.4}
      />,
    );
    expect(html).toContain('<details');
    expect(html).not.toContain('<details open');
    const block = html.indexOf('data-reasoning');
    const answer = html.indexOf('markdown-body');
    expect(block, html).toBeGreaterThan(-1);
    expect(answer, html).toBeGreaterThan(block);
    // The answer's own markup never holds the reasoning.
    expect(html.slice(answer)).not.toContain('The user greets me.');
  });

  it('is absent when there was no reasoning', () => {
    const html = render(<ChatMessage id="m2" role="assistant" content="Hola" tools_used={[]} token_usage={null} />);
    expect(html).not.toContain('data-reasoning');
  });

  it('says it is thinking while the reasoning streams', () => {
    expect(render(<ReasoningBlock reasoning="hmm" streaming />)).toMatch(/Thinking…|Pensando…/);
  });

  it('shows how long the model reasoned', () => {
    expect(render(<ReasoningBlock reasoning="hmm" seconds={2.4} />)).toMatch(/Reasoned for 2[.,]4 s|Razonó durante 2[.,]4 s/);
  });
});
