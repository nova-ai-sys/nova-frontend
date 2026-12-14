import type { SystemMetrics } from '@/lib/types';

const GB = 1024 ** 3;

/** What GET /system/metrics answers on an Apple Silicon Mac. */
export function macSample(overrides: Partial<SystemMetrics> = {}): SystemMetrics {
  return {
    timestamp: 1_797_000_000,
    available: true,
    error: null,
    platform: 'Darwin',
    hostname: 'studio.local',
    uptime_seconds: 93_600,
    cpu: {
      percent: 12.4,
      per_core: [20, 14, 9, 6.6],
      cores_logical: 10,
      cores_physical: 10,
      frequency_mhz: null,
      temperature_celsius: null,
    },
    memory: { total_bytes: 32 * GB, used_bytes: 20 * GB, available_bytes: 12 * GB, percent: 62.5 },
    swap: null,
    gpus: [
      {
        index: 0,
        name: 'Apple M2 Pro',
        utilization_percent: 7,
        memory_used_bytes: 2 * GB,
        memory_total_bytes: 32 * GB,
        memory_percent: 6.3,
        temperature_celsius: null,
        power_watts: null,
      },
    ],
    gpu_backend: 'ioreg',
    disks: [
      {
        device: '/dev/disk3s5',
        mountpoint: '/',
        fstype: 'apfs',
        total_bytes: 494 * GB,
        used_bytes: 300 * GB,
        free_bytes: 194 * GB,
        percent: 60.7,
        holds_models: true,
      },
    ],
    disk_io: null,
    network: null,
    models_path: '/Users/someone/.ollama/models',
    process: { pid: 4242, memory_bytes: 0.5 * GB, cpu_percent: 0.3, threads: 23 },
    ...overrides,
  } as SystemMetrics;
}
