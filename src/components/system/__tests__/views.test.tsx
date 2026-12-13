import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '@/lib/i18n';
import { system } from '@/lib/locales/system';
import type { SystemMetrics } from '@/lib/types';
import { SystemMonitor } from '../SystemMonitor';
import { SystemQuickView } from '../SystemQuickView';
import { percentText, seriesFrom } from '../metricStatus';
import { macSample } from './fixtures';

const metrics = vi.hoisted(() => ({
  current: { samples: [] as unknown[], latest: null as unknown, loading: true, unreachable: false },
}));
vi.mock('@/hooks/useSystemMetrics', () => ({
  HISTORY_WINDOW_MS: 360_000,
  useSystemMetrics: () => metrics.current,
}));

const wrap = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <LanguageProvider>
      <MemoryRouter>{node}</MemoryRouter>
    </LanguageProvider>,
  );

const quick = (latest: SystemMetrics | null, extra: { loading?: boolean; unreachable?: boolean } = {}) =>
  wrap(
    <SystemQuickView
      samples={latest ? [latest] : []}
      latest={latest}
      loading={extra.loading ?? false}
      unreachable={extra.unreachable ?? false}
    />,
  );

const monitor = (latest: SystemMetrics) => {
  metrics.current = { samples: [latest], latest, loading: false, unreachable: false };
  return wrap(<SystemMonitor />);
};

/** Nothing a Mac's missing readings may turn into on screen. */
function expectClean(html: string) {
  expect(html).not.toContain('NaN');
  expect(html).not.toContain('undefined');
  expect(html).not.toContain('null');
  expect(html).not.toContain('not available');
  expect(html).not.toContain('GHz');
  expect(html).not.toContain('°C');
  // No wrapper left behind with nothing in it.
  expect(html).not.toMatch(/<div class="[^"]*"><\/div>\s*<\/section>/);
}

describe('SystemQuickView', () => {
  it('shows CPU, memory, GPU, disk and the NOVA process of a Mac', () => {
    const html = quick(macSample());
    expectClean(html);
    expect(html).toContain('CPU');
    expect(html).toContain('12%');
    expect(html).toContain('10 cores · 10 threads');
    expect(html).toContain('RAM');
    expect(html).toContain('63%');
    expect(html).toContain('Apple M2 Pro');
    expect(html).toContain('7%');
    expect(html).toContain('Disk');
    expect(html).toContain('61%');
    expect(html).toContain('NOVA process');
    expect(html).toContain('PID 4242');
  });

  it('labels the memory of a Mac GPU as shared with the system', () => {
    const html = quick(macSample());
    expect(html).toContain('Memory shared with the system');
    expect(html).not.toContain('VRAM');
    expect(quick(macSample({ gpu_backend: 'nvidia-smi' }))).toContain('VRAM');
  });

  it('keeps showing the data when one reading failed but the host is available', () => {
    const html = quick(macSample({ error: 'throughput: permission denied' }));
    expectClean(html);
    expect(html).toContain('throughput: permission denied');
    expect(html).toContain('One reading could not be taken');
    expect(html).toContain('Apple M2 Pro');
    expect(html).toContain('12%');
  });

  it('shows the swap that can raise the memory card\'s level', () => {
    const GB = 1024 ** 3;
    const html = quick(macSample({ swap: { total_bytes: 14 * GB, used_bytes: 13.5 * GB, percent: 96.1 } }));
    expect(html).toContain('Swap');
    expect(html).toContain('96%');
    expect(html).toContain('critical');
  });

  it('copes with a GPU that reports no load and no memory', () => {
    const sample = macSample();
    sample.gpus[0] = { ...sample.gpus[0], utilization_percent: null, memory_used_bytes: null, memory_percent: null };
    const html = quick(sample);
    expectClean(html);
    expect(html).toContain('—');
    expect(html).not.toContain('Memory shared with the system');
  });

  it('copes with no GPU, no disk and no process at all', () => {
    const html = quick(macSample({ gpus: [], gpu_backend: null, disks: [], process: null }));
    expectClean(html);
    expect(html).toContain('CPU');
    expect(html).not.toContain('GPU');
  });

  it('explains itself when there is nothing to show', () => {
    expect(quick(null, { loading: true })).toContain('Collecting samples');
    expect(quick(null, { unreachable: true })).toContain('not responding');
    const down = quick(macSample({ available: false, cpu: null, memory: null, error: 'psutil is not installed' }));
    expect(down).toContain('psutil is not installed');
  });
});

describe('SystemMonitor (Settings → System)', () => {
  beforeEach(() => {
    metrics.current = { samples: [], latest: null, loading: true, unreachable: false };
  });

  it('renders a Mac without empty rows, NaN or "not available"', () => {
    const html = monitor(macSample());
    expectClean(html);
    expect(html).toContain('Apple M2 Pro');
    expect(html).toContain('Memory shared with the system');
    expect(html).not.toContain('VRAM');
    expect(html).toContain('All healthy');
    expect(html).toContain('studio.local');
  });

  it('shows the data, not an error screen, when `error` is set and the host is available', () => {
    const html = monitor(macSample({ error: 'swap: not permitted' }));
    expectClean(html);
    expect(html).toContain('swap: not permitted');
    expect(html).toContain('NOVA process');
    expect(html).toContain('63%');
  });

  it('no longer says only NVIDIA cards are read when no GPU is found', () => {
    const html = monitor(macSample({ gpus: [], gpu_backend: null }));
    expect(html).toContain('No GPU detected');
    expect(html).toContain('ioreg');
  });
});

describe('helpers and strings', () => {
  it('never prints NaN for a missing percentage', () => {
    expect(percentText(null)).toBe('—');
    expect(percentText(undefined)).toBe('—');
    expect(percentText(Number.NaN)).toBe('—');
    expect(percentText(12.6)).toBe('13%');
  });

  it('skips the samples without a reading', () => {
    const a = macSample({ timestamp: 10 });
    const b = macSample({ timestamp: 12, cpu: null });
    expect(seriesFrom([a, b], (s) => s.cpu?.percent)).toEqual([{ t: 10_000, v: 12.4 }]);
  });

  it('has every string in English and in Spanish', () => {
    expect(Object.keys(system.es).sort()).toEqual(Object.keys(system.en).sort());
    for (const key of Object.keys(system.en)) expect(system.es[key], key).not.toBe('');
  });
});
