import { formatBytes } from '@/lib/utils';
import type { DiskMetrics, SystemMetrics } from '@/lib/types';

/**
 * How a reading is doing. A card keeps its own series hue while `ok` and
 * switches to the status palette once it needs attention — always alongside an
 * icon and a word, so the colour is never the only signal.
 */
export type Level = 'ok' | 'warning' | 'critical';

/**
 * One hue per resource, taken from the theme's categorical tokens so the marks
 * stay legible on both the light and the dark surface. `in`/`out` are reused
 * across the throughput cards so direction always reads the same way.
 */
export const SERIES = {
  cpu: 'var(--cat-teal)',
  ram: 'var(--cat-blue)',
  gpu: 'var(--cat-orange)',
  in: 'var(--cat-blue)',
  out: 'var(--cat-orange)',
} as const;

/** Status hues — never used for a series. */
export const STATUS_COLOR: Record<Exclude<Level, 'ok'>, string> = {
  warning: 'var(--warning)',
  critical: 'var(--cat-red)',
};

/** The same statuses as small text on their own wash, where the hue alone is too pale to read. */
export const STATUS_TEXT: Record<Exclude<Level, 'ok'>, string> = {
  warning: 'var(--warning-text)',
  critical: 'var(--danger-text)',
};

/** A translucent wash of a colour token, for the background behind a status. */
export function tint(color: string, percent = 12): string {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`;
}

/** Where a percentage crosses into trouble, per resource. */
export const THRESHOLDS = {
  cpu: { warning: 85, critical: 95 },
  ram: { warning: 85, critical: 93 },
  swap: { warning: 60, critical: 85 },
  vram: { warning: 85, critical: 95 },
  disk: { warning: 85, critical: 94 },
  /** Tighter: this is the volume that stops NOVA when it fills up. */
  modelsDisk: { warning: 80, critical: 90 },
  gpuTemp: { warning: 80, critical: 88 },
  cpuTemp: { warning: 85, critical: 95 },
} as const;

/** Free space below this on the models volume is critical whatever the %. */
export const MIN_MODELS_FREE_BYTES = 15 * 1024 ** 3;

export function levelFor(
  value: number | null | undefined,
  limits: { warning: number; critical: number },
): Level {
  if (value == null) return 'ok';
  if (value >= limits.critical) return 'critical';
  if (value >= limits.warning) return 'warning';
  return 'ok';
}

/** The worst of several readings — what a card's border should show. */
export function worstLevel(...levels: Level[]): Level {
  if (levels.includes('critical')) return 'critical';
  if (levels.includes('warning')) return 'warning';
  return 'ok';
}

/** The colour a mark wears: its own hue while healthy, status hue once not. */
export function markColor(base: string, level: Level): string {
  return level === 'ok' ? base : STATUS_COLOR[level];
}

export function formatRate(bytesPerSecond: number): string {
  return `${formatBytes(bytesPerSecond)}/s`;
}

export function formatUptime(seconds: number | null): string | null {
  if (seconds == null || seconds <= 0) return null;
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

/** A percentage as text. A reading the host could not take is a dash, never "NaN%". */
export function percentText(value: number | null | undefined, digits = 0): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(digits)}%` : '—';
}

/** One line of a chart out of the samples, skipping the ones without a reading. */
export function seriesFrom(
  samples: SystemMetrics[],
  pick: (s: SystemMetrics) => number | null | undefined,
): { t: number; v: number }[] {
  const points: { t: number; v: number }[] = [];
  for (const sample of samples) {
    const value = pick(sample);
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    points.push({ t: sample.timestamp * 1000, v: value });
  }
  return points;
}

/** A volume's health — the models disk gets the stricter reading. */
export function diskLevel(disk: DiskMetrics): Level {
  const base = levelFor(disk.percent, disk.holds_models ? THRESHOLDS.modelsDisk : THRESHOLDS.disk);
  if (disk.holds_models && disk.free_bytes < MIN_MODELS_FREE_BYTES) return 'critical';
  return base;
}

export interface HostStatus {
  cpu: Level;
  cpuTemp: Level;
  ram: Level;
  swap: Level;
  gpus: { vram: Level; temp: Level }[];
  disks: Level[];
  warnings: number;
  criticals: number;
}

/** Every level derived once, so a header summary and its cards always agree. */
export function deriveStatus(latest: SystemMetrics | null): HostStatus | null {
  if (!latest?.available) return null;
  const cpu = levelFor(latest.cpu?.percent, THRESHOLDS.cpu);
  const cpuTemp = levelFor(latest.cpu?.temperature_celsius, THRESHOLDS.cpuTemp);
  const ram = levelFor(latest.memory?.percent, THRESHOLDS.ram);
  const swap = levelFor(latest.swap?.percent, THRESHOLDS.swap);
  const gpus = (latest.gpus ?? []).map((gpu) => ({
    vram: levelFor(gpu.memory_percent, THRESHOLDS.vram),
    temp: levelFor(gpu.temperature_celsius, THRESHOLDS.gpuTemp),
  }));
  const disks = (latest.disks ?? []).map(diskLevel);

  const all: Level[] = [cpu, cpuTemp, ram, swap, ...gpus.flatMap((g) => [g.vram, g.temp]), ...disks];
  return {
    cpu, cpuTemp, ram, swap, gpus, disks,
    warnings: all.filter((l) => l === 'warning').length,
    criticals: all.filter((l) => l === 'critical').length,
  };
}

/**
 * A Mac's GPU has no memory of its own: it draws on the machine's, so its
 * "total" is all of the RAM. The API reads those through `ioreg`.
 */
export function gpuSharesMemory(latest: Pick<SystemMetrics, 'gpu_backend'>): boolean {
  return latest.gpu_backend === 'ioreg';
}
