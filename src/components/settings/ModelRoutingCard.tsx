import { useEffect, useState } from 'react';
import { Route } from 'lucide-react';
import { Notice, Switch } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';
import { useI18n } from '@/lib/i18n';
import { formatDecimal, routingFit } from '@/lib/modelRouting';
import type { LLMProvider, OllamaModel, SettingsData } from '@/lib/types';

type RoutingUpdate = { routing_enabled?: boolean; light_model?: string; heavy_model?: string };

/**
 * Settings → Models: let NOVA pick a light or a heavy local model per message.
 *
 * Every change is saved at once, like the model list above it. Only Ollama
 * routes; with a cloud provider the card says so and offers nothing to change.
 */
export function ModelRoutingCard({ provider, settings, models, memoryBytes, onSave }: {
  provider: LLMProvider;
  settings: SettingsData | null;
  /** The installed Ollama models, with their sizes. */
  models: OllamaModel[];
  /** This machine's memory, when known, to tell whether both models fit. */
  memoryBytes?: number | null;
  onSave: (update: RoutingUpdate) => Promise<SettingsData>;
}) {
  const { t, lang } = useI18n();
  const gb = (n: number | null) => (n == null ? '' : formatDecimal(n, lang));
  const [enabled, setEnabled] = useState(Boolean(settings?.routing_enabled));
  const [light, setLight] = useState(settings?.light_model ?? '');
  const [heavy, setHeavy] = useState(settings?.heavy_model || settings?.model_name || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEnabled(Boolean(settings?.routing_enabled));
    setLight(settings?.light_model ?? '');
    setHeavy(settings?.heavy_model || settings?.model_name || '');
  }, [settings?.routing_enabled, settings?.light_model, settings?.heavy_model, settings?.model_name]);

  const isOllama = provider === 'ollama';
  const names = models.map((m) => m.name);
  // A chosen model that is not (or no longer) installed still shows as chosen.
  const options = (current: string) => (current && !names.includes(current) ? [current, ...names] : names);
  const fit = routingFit(models, light, heavy, memoryBytes);

  const save = async (update: RoutingUpdate) => {
    setSaving(true); setError('');
    try {
      await onSave(update);
    } catch {
      setError(t('route.saveError'));
    } finally { setSaving(false); }
  };

  return (
    <div className="rounded-xl border border-line bg-muted/30 p-3">
      <div className="flex items-start gap-3">
        <Route className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-fg">{t('route.title')}</p>
          <p className="mt-0.5 text-[11px] text-fg-subtle">
            {isOllama ? t('route.explain') : t('route.cloudOnly')}
          </p>
        </div>
        <Switch
          checked={isOllama && enabled}
          disabled={!isOllama || saving}
          label={t('route.title')}
          onChange={(on) => { setEnabled(on); void save({ routing_enabled: on }); }}
        />
      </div>

      {isOllama && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label={t('route.light')} hint={fit.lightGb != null ? `${gb(fit.lightGb)} GB` : undefined}>
            {(ids) => (
              <Select
                {...ids}
                value={light}
                disabled={!enabled || saving}
                onChange={(e) => { setLight(e.target.value); void save({ light_model: e.target.value }); }}
              >
                {!light && <option value="">{t('route.none')}</option>}
                {options(light).map((name) => <option key={name} value={name}>{name}</option>)}
              </Select>
            )}
          </Field>
          <Field label={t('route.heavy')} hint={fit.heavyGb != null ? `${gb(fit.heavyGb)} GB` : undefined}>
            {(ids) => (
              <Select
                {...ids}
                value={heavy}
                disabled={!enabled || saving}
                onChange={(e) => { setHeavy(e.target.value); void save({ heavy_model: e.target.value }); }}
              >
                {options(heavy).map((name) => <option key={name} value={name}>{name}</option>)}
              </Select>
            )}
          </Field>
        </div>
      )}

      {isOllama && enabled && !light && (
        <Notice tone="info" className="mt-3 text-xs">{t('route.noLight')}</Notice>
      )}
      {isOllama && enabled && fit.tooBig && (
        <Notice tone="warning" className="mt-3 text-xs">
          {t('route.tooBig', { total: gb(fit.totalGb), light: gb(fit.lightGb), heavy: gb(fit.heavyGb) })}
        </Notice>
      )}
      {error && <p className="mt-2 text-[11px] text-danger-text">{error}</p>}
    </div>
  );
}
