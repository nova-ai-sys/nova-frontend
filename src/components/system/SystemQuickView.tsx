import { useMemo } from 'react';
import { Cpu, Gauge, HardDrive, MemoryStick, Sparkles, Zap } from 'lucide-react';
import { MetricChart } from './MetricChart';
import {
  SERIES, STATUS_COLOR,
  deriveStatus, gpuSharesMemory, markColor, percentText, seriesFrom, worstLevel,
  type Level,
} from './metricStatus';
import { Card, Chip, Meter, Notice, PartialNotice } from './parts';
import { useI18n } from '@/lib/i18n';
import { formatBytes } from '@/lib/utils';
import type { SystemMetrics } from '@/lib/types';

/** Shorter than in the settings: this is the glance, not the study. */
const CHART_HEIGHT = 56;

export interface SystemQuickViewProps {
  samples: SystemMetrics[];
  latest: SystemMetrics | null;
  loading: boolean;
  unreachable: boolean;
}

/**
 * The quick view of the host: CPU, memory and GPU over time, then the disk
 * and NOVA's own share. Everything else lives in Settings → System.
 */
export function SystemQuickView({ samples, latest, loading, unreachable }: SystemQuickViewProps) {
  const { t } = useI18n();
  const cpuPoints = useMemo(() => seriesFrom(samples, (s) => s.cpu?.percent), [samples]);
  const ramPoints = useMemo(() => seriesFrom(samples, (s) => s.memory?.percent), [samples]);
  const status = useMemo(() => deriveStatus(latest), [latest]);

  if (unreachable && !latest) return <Notice>{t('sys.unreachable')}</Notice>;
  if (loading || !latest) return <Notice>{t('sys.waiting')}</Notice>;
  if (!latest.available || !status) return <Notice>{latest.error || t('sys.unavailable')}</Notice>;

  const sharedMemory = gpuSharesMemory(latest);
  const gpus = latest.gpus ?? [];
  const disks = latest.disks ?? [];

  return (
    <>
      {unreachable && (
        <p className="mb-2 text-[11px]" style={{ color: STATUS_COLOR.warning }}>
          {t('sys.unreachable')}
        </p>
      )}
      <PartialNotice error={latest.error} />

      <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(200px,1fr))]">
        {latest.cpu && (
          <Card
            icon={<Cpu className="h-3.5 w-3.5" />}
            title={t('sys.cpu')}
            subtitle={
              latest.cpu.cores_physical != null && latest.cpu.cores_logical != null
                ? t('sys.cores', {
                    physical: String(latest.cpu.cores_physical),
                    logical: String(latest.cpu.cores_logical),
                  })
                : undefined
            }
            value={percentText(latest.cpu.percent)}
            level={worstLevel(status.cpu, status.cpuTemp)}
            color={markColor(SERIES.cpu, status.cpu)}
          >
            <MetricChart
              label={t('sys.cpuChart')}
              height={CHART_HEIGHT}
              series={[{ name: t('sys.cpu'), color: markColor(SERIES.cpu, status.cpu), points: cpuPoints }]}
            />
          </Card>
        )}

        {latest.memory && (
          <Card
            icon={<MemoryStick className="h-3.5 w-3.5" />}
            title={t('sys.ram')}
            subtitle={`${formatBytes(latest.memory.used_bytes)} / ${formatBytes(latest.memory.total_bytes)}`}
            value={percentText(latest.memory.percent)}
            level={worstLevel(status.ram, status.swap)}
            color={markColor(SERIES.ram, status.ram)}
          >
            <MetricChart
              label={t('sys.ramChart')}
              height={CHART_HEIGHT}
              series={[{ name: t('sys.ram'), color: markColor(SERIES.ram, status.ram), points: ramPoints }]}
            />
            {/* Swap can be what raises this card's level, so it has to be in sight. */}
            {latest.swap && (
              <Meter
                percent={latest.swap.percent}
                color={markColor(SERIES.ram, status.swap)}
                caption={t('sys.swap')}
              />
            )}
          </Card>
        )}

        {gpus.map((gpu, i) => {
          const gpuStatus = status.gpus[i] ?? { vram: 'ok' as Level, temp: 'ok' as Level };
          return (
            <Card
              key={gpu.index}
              icon={<Zap className="h-3.5 w-3.5" />}
              title={t('sys.gpu')}
              subtitle={gpu.name}
              value={percentText(gpu.utilization_percent)}
              level={worstLevel(gpuStatus.vram, gpuStatus.temp)}
              color={SERIES.gpu}
            >
              <MetricChart
                label={t('sys.gpuChart')}
                height={CHART_HEIGHT}
                series={[{
                  name: t('sys.gpu'),
                  color: SERIES.gpu,
                  points: seriesFrom(samples, (s) => s.gpus?.find((g) => g.index === gpu.index)?.utilization_percent),
                }]}
              />
              {gpu.memory_percent != null && gpu.memory_used_bytes != null && gpu.memory_total_bytes != null && (
                <>
                  <Meter
                    percent={gpu.memory_percent}
                    color={markColor(SERIES.gpu, gpuStatus.vram)}
                    caption={`${formatBytes(gpu.memory_used_bytes)} / ${formatBytes(gpu.memory_total_bytes)}`}
                  />
                  {/* Its own line, free to wrap: a narrow card must not cut the label short. */}
                  <p className="mt-1 text-[11px] text-fg-muted">{t(sharedMemory ? 'sysq.sharedMemory' : 'sys.vram')}</p>
                </>
              )}
            </Card>
          );
        })}

        {disks.length > 0 && (
          <Card
            icon={<HardDrive className="h-3.5 w-3.5" />}
            title={t('sysq.disk')}
            level={worstLevel(...status.disks)}
            color={SERIES.ram}
          >
            <div className="-mt-2">
              {disks.map((disk, index) => {
                const level = status.disks[index] ?? 'ok';
                return (
                  <div key={disk.mountpoint}>
                    <Meter
                      percent={disk.percent}
                      color={markColor(SERIES.ram, level)}
                      caption={`${disk.mountpoint} · ${formatBytes(disk.used_bytes)} / ${formatBytes(disk.total_bytes)}`}
                    />
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-fg-muted">
                      {t('sys.free', { value: formatBytes(disk.free_bytes) })}
                      {disk.holds_models && (
                        <Chip icon={<Sparkles className="h-2.5 w-2.5" aria-hidden />}>{t('sys.models')}</Chip>
                      )}
                    </p>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {latest.process && (
          <Card
            icon={<Gauge className="h-3.5 w-3.5" />}
            title={t('sys.process')}
            subtitle={`PID ${latest.process.pid}`}
            value={formatBytes(latest.process.memory_bytes)}
            color={SERIES.cpu}
          >
            <div className="flex flex-wrap gap-1.5">
              <Chip icon={<Cpu className="h-3 w-3" aria-hidden />}>
                {percentText(latest.process.cpu_percent, 1)}
              </Chip>
              <Chip>{latest.process.threads} {t('sys.threads')}</Chip>
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
