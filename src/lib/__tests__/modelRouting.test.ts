import { describe, expect, it } from 'vitest';
import { formatDecimal, modelTitle, routeReasonKey, routingFit } from '../modelRouting';
import type { OllamaModel } from '../types';

const GB = 1024 ** 3;
const model = (name: string, gb: number): OllamaModel => ({ name, size: gb * GB, modified_at: '', tier: 'unknown' });
const MODELS = [model('qwen3:4b', 2.6), model('qwen3:14b', 9.3), model('gpt-oss:20b', 13.8)];
const MAC_24GB = 24 * GB;

describe('routingFit', () => {
  it('lets a light and a heavy model share 24 GB', () => {
    expect(routingFit(MODELS, 'qwen3:4b', 'qwen3:14b', MAC_24GB)).toEqual({
      lightGb: 2.6, heavyGb: 9.3, totalGb: 11.9, tooBig: false,
    });
  });

  it('warns when both models are 9 GB or more, memory known or not', () => {
    expect(routingFit(MODELS, 'qwen3:14b', 'gpt-oss:20b', MAC_24GB).tooBig).toBe(true);
    expect(routingFit(MODELS, 'qwen3:14b', 'gpt-oss:20b').tooBig).toBe(true);
    expect(routingFit(MODELS, 'qwen3:14b', 'gpt-oss:20b').totalGb).toBe(23.1);
  });

  it('warns when the pair exceeds what this machine can hold', () => {
    // 16.4 GB of weights plus their caches is more than a 24 GB Mac gives a model.
    expect(routingFit(MODELS, 'qwen3:4b', 'gpt-oss:20b', MAC_24GB).tooBig).toBe(true);
    expect(routingFit(MODELS, 'qwen3:4b', 'gpt-oss:20b', 32 * GB).tooBig).toBe(false);
  });

  it('says nothing about sizes it does not know, or a single model', () => {
    expect(routingFit(MODELS, '', 'qwen3:14b')).toEqual({ lightGb: null, heavyGb: 9.3, totalGb: null, tooBig: false });
    expect(routingFit(MODELS, 'mystery', 'gpt-oss:20b').tooBig).toBe(false);
    expect(routingFit(MODELS, 'qwen3:14b', 'qwen3:14b').tooBig).toBe(false);
  });
});

describe('route reasons', () => {
  it('maps the API codes to translation keys', () => {
    expect(routeReasonKey('simple')).toEqual({ key: 'route.reason.simple', detail: '' });
    expect(routeReasonKey('keyword:compara')).toEqual({ key: 'route.reason.keyword', detail: 'compara' });
    expect(routeReasonKey('escalated:error')?.key).toBe('route.reason.escalated.error');
    expect(routeReasonKey('escalated:plan')?.key).toBe('route.reason.escalated.plan');
    expect(routeReasonKey('escalated:other')?.key).toBe('route.reason.escalated');
    expect(routeReasonKey('brand_new')).toEqual({ key: 'route.reason.other', detail: 'brand_new' });
    expect(routeReasonKey(undefined)).toBeNull();
  });

  it('builds the title from the model and the reason', () => {
    const t = (key: string, vars?: Record<string, string | number>) => `${key}${vars ? JSON.stringify(vars) : ''}`;
    expect(modelTitle(t, 'qwen3:4b')).toBe('route.answeredBy{"model":"qwen3:4b"}');
    expect(modelTitle(t, 'qwen3:4b', 'simple')).toBe('route.answeredBy{"model":"qwen3:4b"} · route.reason.simple{"detail":""}');
  });
});

describe('formatDecimal', () => {
  it('writes decimals the reader’s way', () => {
    expect(formatDecimal(2.1, 'es')).toBe('2,1');
    expect(formatDecimal(2.1, 'en')).toBe('2.1');
    expect(formatDecimal(12, 'en')).toBe('12');
  });
});
