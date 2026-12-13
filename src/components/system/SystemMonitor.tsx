import { useMemo } from 'react';
import { Cpu, Gauge, HardDrive, MemoryStick, Network, Sparkles, Thermometer, Zap } from 'lucide-react';
import { MetricChart, type MetricSeries } from './MetricChart';
import {
  SERIES, STATUS_COLOR,
  deriveStatus, formatRate, formatUptime, gpuSharesMemory, markColor, percentText, seriesFrom, worstLevel,
  type Level,
} from './metricStatus';
import { Card, Chip, CoreBars, Meter, Notice, PartialNotice, StatusBadge, StatusSummary } from './parts';
import { usePageVisible } from './usePageVisible';
import { useSystemMetrics, HISTORY_WINDOW_MS } from '@/hooks/useSystemMetrics';
import { useI18n } from '@/lib/i18n';
import { formatBytes } from '@/lib/utils';

const WINDOW_MINUTES = Math.round(HISTORY_WINDOW_MS / 60000);

/* ── Dock ─────────────────────────────────────────────────── */

/**
 * Live resource readings from the machine NOVA runs on, as a section of the
 * settings. Polling only runs while it is on screen and the browser tab is the
 * visible one — an idle chat should not be hitting the API twice a second —
 * but the samples survive leaving it, so coming back continues the same lines.
 */
export function SystemMonitor() {
  const { t } = useI18n();
  const { samples, latest, loading, unreachable } = useSystemMetrics(usePageVisible());

  const cpuPoints = useMemo(() => seriesFrom(samples, (s) => s.cpu?.percent), [samples]);
  const ramPoints = useMemo(() => seriesFrom(samples, (s) => s.memory?.percent), [samples]);
  const ioSeries = useMemo<MetricSeries[]>(
    () => [
      { name: t('sys.read'), color: SERIES.in, points: seriesFrom(samples, (s) => s.disk_io?.read_bytes_per_sec) },
      { name: t('sys.write'), color: SERIES.out, points: seriesFrom(samples, (s) => s.disk_io?.write_bytes_per_sec) },
    ],
    [samples, t],
  );
  const netSeries = useMemo<MetricSeries[]>(
    () => [
      { name: t('sys.received'), color: SERIES.in, points: seriesFrom(samples, (s) => s.network?.received_bytes_per_sec) },
      { name: t('sys.sent'), color: SERIES.out, points: seriesFrom(samples, (s) => s.network?.sent_bytes_per_sec) },
    ],
    [samples, t],
  );

  const status = useMemo(() => deriveStatus(latest), [latest]);
  const sharedMemory = latest ? gpuSharesMemory(latest) : false;

  const hostLine = latest
    ? [
        latest.hostname,
        latest.platform,
        formatUptime(latest.uptime_seconds)
          ? t('sys.uptime', { value: formatUptime(latest.uptime_seconds) as string })
          : null,
        t('sys.window', { minutes: String(WINDOW_MINUTES) }),
      ]
        .filter(Boolean)
        .join(' · ')
    : t('sys.window', { minutes: String(WINDOW_MINUTES) });

  return (
    <section aria-label={t('sys.title')} className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="flex flex-col">
            <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <Gauge className="h-4 w-4 shrink-0 text-accent-text" />
                <h2 className="shrink-0 text-xs font-bold tracking-wide text-accent-text">
                  {t('sys.title')}
                </h2>
                <span className="truncate text-[11px] text-fg-muted">{hostLine}</span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <StatusSummary status={status} />
              </div>
            </header>

            <div className="p-3">
              {unreachable && !latest ? (
                <Notice>{t('sys.unreachable')}</Notice>
              ) : loading || !latest ? (
                <Notice>{t('sys.waiting')}</Notice>
              ) : !latest.available ? (
                <Notice>{latest.error || t('sys.unavailable')}</Notice>
              ) : (
                <>
                  {unreachable && (
                    <p className="mb-2 text-[11px]" style={{ color: STATUS_COLOR.warning }}>
                      {t('sys.unreachable')}
                    </p>
                  )}
                  <PartialNotice error={latest.error} />

                  <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">
                    {latest.cpu && status && (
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
                          series={[{
                            name: t('sys.cpu'),
                            color: markColor(SERIES.cpu, status.cpu),
                            points: cpuPoints,
                          }]}
                        />
                        <CoreBars
                          cores={latest.cpu.per_core ?? []}
                          color={markColor(SERIES.cpu, status.cpu)}
                        />
                        {/* Apple Silicon reports neither: no row at all rather than an empty one. */}
                        {(latest.cpu.frequency_mhz != null || latest.cpu.temperature_celsius != null) && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {latest.cpu.frequency_mhz != null && (
                              <Chip>{(latest.cpu.frequency_mhz / 1000).toFixed(2)} GHz</Chip>
                            )}
                            {latest.cpu.temperature_celsius != null && (
                              <Chip icon={<Thermometer className="h-3 w-3" />} level={status.cpuTemp}>
                                {latest.cpu.temperature_celsius.toFixed(0)}°C
                              </Chip>
                            )}
                          </div>
                        )}
                      </Card>
                    )}

                    {latest.memory && status && (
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
                          series={[{
                            name: t('sys.ram'),
                            color: markColor(SERIES.ram, status.ram),
                            points: ramPoints,
                          }]}
                        />
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Chip>{t('sys.freeRam', { value: formatBytes(latest.memory.available_bytes) })}</Chip>
                        </div>
                        {latest.swap && (
                          <Meter
                            percent={latest.swap.percent}
                            color={markColor(SERIES.ram, status.swap)}
                            caption={`${t('sys.swap')} · ${formatBytes(latest.swap.used_bytes)} / ${formatBytes(latest.swap.total_bytes)}`}
                          />
                        )}
                      </Card>
                    )}

                    {latest.gpus.map((gpu, i) => {
                      const gpuStatus = status?.gpus[i] ?? { vram: 'ok' as Level, temp: 'ok' as Level };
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
                            series={[{
                              name: t('sys.gpu'),
                              color: SERIES.gpu,
                              points: seriesFrom(
                                samples,
                                (s) => s.gpus.find((g) => g.index === gpu.index)?.utilization_percent,
                              ),
                            }]}
                          />
                          {gpu.memory_percent != null && gpu.memory_used_bytes != null && gpu.memory_total_bytes != null && (
                            <Meter
                              percent={gpu.memory_percent}
                              color={markColor(SERIES.gpu, gpuStatus.vram)}
                              caption={
                                sharedMemory
                                  ? t('sysq.sharedMemory')
                                  : `${t('sys.vram')} · ${formatBytes(gpu.memory_used_bytes)} / ${formatBytes(gpu.memory_total_bytes)}`
                              }
                            />
                          )}
                          {(gpu.temperature_celsius != null || gpu.power_watts != null || gpu.memory_percent != null) && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {sharedMemory && gpu.memory_used_bytes != null && gpu.memory_total_bytes != null && (
                                <Chip>{formatBytes(gpu.memory_used_bytes)} / {formatBytes(gpu.memory_total_bytes)}</Chip>
                              )}
                              {gpu.temperature_celsius != null && (
                                <Chip icon={<Thermometer className="h-3 w-3" />} level={gpuStatus.temp}>
                                  {gpu.temperature_celsius.toFixed(0)}°C
                                </Chip>
                              )}
                              {gpu.power_watts != null && <Chip>{gpu.power_watts.toFixed(0)} W</Chip>}
                              {gpu.memory_percent != null && !sharedMemory && (
                                <Chip level={gpuStatus.vram}>
                                  {t('sys.vramShort', { value: percentText(gpu.memory_percent) })}
                                </Chip>
                              )}
                            </div>
                          )}
                        </Card>
                      );
                    })}

                    {latest.disks.length > 0 && status && (
                      <Card
                        icon={<HardDrive className="h-3.5 w-3.5" />}
                        title={t('sys.storage')}
                        subtitle={latest.models_path ?? undefined}
                        level={worstLevel(...status.disks)}
                        color={SERIES.ram}
                      >
                        <div className="space-y-2.5">
                          {latest.disks.map((disk, index) => {
                            const level = status.disks[index] ?? 'ok';
                            return (
                              <div key={disk.mountpoint}>
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <span className="shrink-0 text-[11px] font-semibold text-fg">
                                      {disk.mountpoint}
                                    </span>
                                    {disk.holds_models && (
                                      <Chip icon={<Sparkles className="h-2.5 w-2.5" />}>
                                        {t('sys.models')}
                                      </Chip>
                                    )}
                                    <StatusBadge level={level} />
                                  </div>
                                  <span
                                    className="shrink-0 text-[11px] font-bold tabular-nums"
                                    style={{ color: level === 'ok' ? undefined : STATUS_COLOR[level] }}
                                  >
                                    {percentText(disk.percent)}
                                  </span>
                                </div>
                                <Meter
                                  percent={disk.percent}
                                  color={markColor(SERIES.ram, level)}
                                  caption={`${formatBytes(disk.used_bytes)} / ${formatBytes(disk.total_bytes)}`}
                                  trailing={t('sys.free', { value: formatBytes(disk.free_bytes) })}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </Card>
                    )}

                    {latest.disk_io && (
                      <Card
                        icon={<HardDrive className="h-3.5 w-3.5" />}
                        title={t('sys.diskIo')}
                        subtitle={`${t('sys.read')} ${formatRate(latest.disk_io.read_bytes_per_sec)} · ${t('sys.write')} ${formatRate(latest.disk_io.write_bytes_per_sec)}`}
                        color={SERIES.in}
                      >
                        <MetricChart
                          label={t('sys.diskIoChart')}
                          series={ioSeries}
                          max="auto"
                          formatValue={formatRate}
                        />
                      </Card>
                    )}

                    {latest.network && (
                      <Card
                        icon={<Network className="h-3.5 w-3.5" />}
                        title={t('sys.network')}
                        subtitle={`↓ ${formatRate(latest.network.received_bytes_per_sec)} · ↑ ${formatRate(latest.network.sent_bytes_per_sec)}`}
                        color={SERIES.in}
                      >
                        <MetricChart
                          label={t('sys.networkChart')}
                          series={netSeries}
                          max="auto"
                          formatValue={formatRate}
                        />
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
                          <Chip icon={<Cpu className="h-3 w-3" />}>
                            {percentText(latest.process.cpu_percent, 1)}
                          </Chip>
                          <Chip>{latest.process.threads} {t('sys.threads')}</Chip>
                          {latest.gpu_backend && <Chip>{latest.gpu_backend}</Chip>}
                        </div>
                        {latest.models_path && (
                          <p className="mt-2 break-all text-[11px] text-fg-muted">
                            {t('sys.modelsAt', { path: latest.models_path })}
                          </p>
                        )}
                      </Card>
                    )}
                  </div>

                  {latest.gpus.length === 0 && (
                    <p className="mt-3 text-center text-[11px] text-fg-muted">
                      {t('sys.noGpu')} — {t('sysq.gpuHint')}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
    </section>
  );
}
