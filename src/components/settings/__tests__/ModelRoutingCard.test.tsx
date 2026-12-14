import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/lib/i18n';
import type { OllamaModel, SettingsData } from '@/lib/types';
import { ChatMessage } from '@/components/chat/ChatMessage';
import { ModelRoutingCard } from '../ModelRoutingCard';

/** Markup only: no browser here, so these check what a screen says, not clicks. */
function render(node: ReactNode, language: 'en' | 'es' = 'en'): string {
  vi.stubGlobal('navigator', { language });
  vi.stubGlobal('localStorage', { getItem: () => language, setItem: () => {} });
  return renderToStaticMarkup(<LanguageProvider>{node}</LanguageProvider>);
}

afterEach(() => vi.unstubAllGlobals());

const GB = 1024 ** 3;
const MODELS: OllamaModel[] = [
  { name: 'qwen3:4b', size: 2.6 * GB, modified_at: '', tier: 'basic' },
  { name: 'qwen3:14b', size: 9.3 * GB, modified_at: '', tier: 'intermediate' },
  { name: 'gpt-oss:20b', size: 13.8 * GB, modified_at: '', tier: 'advanced' },
];
const settings = (patch: Partial<SettingsData> = {}): SettingsData => ({
  provider: 'ollama', model_name: 'qwen3:14b', temperature: 0.7, ollama_base_url: '', model_tiers: {},
  openai_key_set: false, anthropic_key_set: false, openai_key_masked: '', anthropic_key_masked: '',
  gemini_key_set: false, gemini_key_masked: '',
  routing_enabled: true, light_model: 'qwen3:4b', heavy_model: 'qwen3:14b',
  ...patch,
});
const onSave = async () => settings();

describe('ModelRoutingCard', () => {
  it('offers the switch and both installed-model lists', () => {
    const html = render(<ModelRoutingCard provider="ollama" settings={settings()} models={MODELS} memoryBytes={24 * GB} onSave={onSave} />);
    expect(html).toContain('Choose the model automatically');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('Light model');
    expect(html).toContain('Heavy model');
    expect(html).toContain('2.6 GB');
    expect(html).toContain('9.3 GB');
    expect(html).not.toContain('will not fit');
  });

  it('is in Spanish too', () => {
    const html = render(<ModelRoutingCard provider="ollama" settings={settings()} models={MODELS} onSave={onSave} />, 'es');
    expect(html).toContain('Elegir modelo automáticamente');
    expect(html).toContain('Modelo ligero');
  });

  it('disables the lists while the switch is off', () => {
    const html = render(<ModelRoutingCard provider="ollama" settings={settings({ routing_enabled: false })} models={MODELS} onSave={onSave} />);
    expect(html).toContain('aria-checked="false"');
    expect(html.match(/<select[^>]*disabled/g)).toHaveLength(2);
  });

  it('warns when the two models do not fit together', () => {
    const html = render(<ModelRoutingCard provider="ollama" settings={settings({ light_model: 'qwen3:14b', heavy_model: 'gpt-oss:20b' })} models={MODELS} onSave={onSave} />);
    expect(html).toContain('Together they take 23.1 GB (9.3 GB + 13.8 GB)');
    const es = render(<ModelRoutingCard provider="ollama" settings={settings({ light_model: 'qwen3:14b', heavy_model: 'gpt-oss:20b' })} models={MODELS} onSave={onSave} />, 'es');
    expect(es).toContain('Juntos ocupan 23,1 GB (9,3 GB + 13,8 GB)');
  });

  it('says when no light model is installed', () => {
    const html = render(<ModelRoutingCard provider="ollama" settings={settings({ light_model: '' })} models={MODELS.slice(1)} onSave={onSave} />);
    expect(html).toContain('None installed');
    expect(html).toContain('No light model is installed yet');
  });

  it('explains that a cloud provider does not route, and offers nothing to change', () => {
    const html = render(<ModelRoutingCard provider="anthropic" settings={settings({ provider: 'anthropic' })} models={[]} onSave={onSave} />);
    expect(html).toContain('Only with Ollama');
    expect(html).toContain('disabled=""');
    expect(html).not.toContain('<select');
  });
});

describe('the line under a reply', () => {
  it('names the model, with the reason as its title', () => {
    const html = render(
      <ChatMessage id="m1" role="assistant" content="Hola" tools_used={[]} token_usage={null}
        elapsed_seconds={2.1} model="qwen3:4b" route_reason="simple" />,
      'es',
    );
    expect(html).toContain('qwen3:4b');
    expect(html).toContain('2,1 s');
    expect(html).toContain('title="Ha respondido qwen3:4b · un mensaje sencillo"');
  });
});
