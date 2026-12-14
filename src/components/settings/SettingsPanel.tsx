import { Badge } from '@/components/ui/Feedback';
import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Server, Cpu, Zap, Sparkles, CircleDot, RefreshCw, Loader2, Power,
  Download, Check, AlertTriangle, KeyRound,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { OllamaIcon, OpenAIIcon, AnthropicIcon, GeminiIcon } from '@/components/ui/BrandIcons';
import { useI18n } from '@/lib/i18n';
import {
  getSettings, updateSettings, fetchOllamaModels, getOllamaStatus, startOllama,
  getOllamaCatalog, testProvider, pullOllamaModel, getSystemMetrics,
} from '@/lib/api';
import { ModelRoutingCard } from './ModelRoutingCard';
import type {
  SettingsData, OllamaModel, OllamaCatalogModel, ProviderModel, LLMProvider,
} from '@/lib/types';

const PROVIDERS: { id: LLMProvider; label: string; icon: typeof OllamaIcon }[] = [
  { id: 'ollama', label: 'Ollama', icon: OllamaIcon },
  { id: 'openai', label: 'OpenAI', icon: OpenAIIcon },
  { id: 'anthropic', label: 'Anthropic', icon: AnthropicIcon },
  { id: 'gemini', label: 'Gemini', icon: GeminiIcon },
];

type CloudProvider = Exclude<LLMProvider, 'ollama'>;

/** What each cloud provider calls its key, in the API and on screen. */
const CLOUD: Record<CloudProvider, {
  name: string;
  field: 'openai_api_key' | 'anthropic_api_key' | 'gemini_api_key';
  isSet: 'openai_key_set' | 'anthropic_key_set' | 'gemini_key_set';
  masked: 'openai_key_masked' | 'anthropic_key_masked' | 'gemini_key_masked';
  placeholder: string;
}> = {
  openai: { name: 'OpenAI', field: 'openai_api_key', isSet: 'openai_key_set', masked: 'openai_key_masked', placeholder: 'sk-...' },
  anthropic: { name: 'Anthropic', field: 'anthropic_api_key', isSet: 'anthropic_key_set', masked: 'anthropic_key_masked', placeholder: 'sk-ant-...' },
  gemini: { name: 'Gemini', field: 'gemini_api_key', isSet: 'gemini_key_set', masked: 'gemini_key_masked', placeholder: 'AIza...' },
};

const TIER_META: Record<string, { key: string; icon: typeof Zap; color: string }> = {
  basic: { key: 'set.tier.basic', icon: Zap, color: 'text-accent-text' },
  intermediate: { key: 'set.tier.intermediate', icon: Cpu, color: 'text-info-text' },
  advanced: { key: 'set.tier.advanced', icon: Sparkles, color: 'text-violet-text' },
  unknown: { key: 'set.tier.unknown', icon: CircleDot, color: 'text-fg-muted' },
};
const TIER_ORDER = ['basic', 'intermediate', 'advanced', 'unknown'];
/** The body of the section; the page around it supplies the title. */
export function SettingsPanel() {
  const open = true;
  const { t } = useI18n();
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [provider, setProvider] = useState<LLMProvider>('ollama');
  const cloud = provider === 'ollama' ? null : CLOUD[provider];
  const [temperature, setTemperature] = useState(0.7);
  const [tempMsg, setTempMsg] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  // Ollama
  const [ollamaRunning, setOllamaRunning] = useState(false);
  const [ollamaModels, setOllamaModels] = useState<OllamaModel[]>([]);
  const [catalog, setCatalog] = useState<OllamaCatalogModel[]>([]);
  const [starting, setStarting] = useState(false);
  const [pulling, setPulling] = useState<string | null>(null);
  const [pullPct, setPullPct] = useState(0);
  const pullAbort = useRef<AbortController | null>(null);
  // This machine's memory, read once: whether two models fit together.
  const [memoryBytes, setMemoryBytes] = useState<number | null>(null);

  // Cloud providers
  const [apiKey, setApiKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [providerModels, setProviderModels] = useState<ProviderModel[]>([]);
  const [testError, setTestError] = useState('');

  const refreshOllama = useCallback(async () => {
    const status = await getOllamaStatus().catch(() => ({ running: false, base_url: '' }));
    setOllamaRunning(status.running);
    if (status.running) {
      setOllamaModels(await fetchOllamaModels().catch(() => []));
      setCatalog(await getOllamaCatalog().catch(() => []));
    } else {
      setOllamaModels([]);
      setCatalog([]);
    }
  }, []);

  // Read through a ref: `t` changes with the language, and the language
  // switch lives in this panel, so depending on it reset the whole panel
  // (typed key, test results) on every language change.
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const loadAll = useCallback(async () => {
    setMsg(''); setTempMsg(''); setTestError('');
    setProviderModels([]); setApiKey('');
    try {
      const s = await getSettings();
      setSettings(s);
      setProvider(s.provider);
      setTemperature(s.temperature);
    } catch {
      setMsg(tRef.current('set.loadError'));
    }
    await refreshOllama();
  }, [refreshOllama]);

  useEffect(() => { if (open) loadAll(); }, [open, loadAll]);

  useEffect(() => {
    if (!open || ollamaRunning || provider !== 'ollama') return;
    const id = setInterval(refreshOllama, 4000);
    return () => clearInterval(id);
  }, [open, ollamaRunning, provider, refreshOllama]);

  useEffect(() => () => pullAbort.current?.abort(), []);

  useEffect(() => {
    getSystemMetrics()
      .then((m) => setMemoryBytes(m.memory?.total_bytes ?? null))
      .catch(() => setMemoryBytes(null));
  }, []);

  const saveRouting = async (update: Parameters<typeof updateSettings>[0]) => {
    const s = await updateSettings(update);
    setSettings(s);
    return s;
  };

  const activeModel = settings?.model_name;
  const activeProvider = settings?.provider;
  /** NOVA picks a light or a heavy model per message: nothing to choose by hand. */
  const routingOn = provider === 'ollama' && Boolean(settings?.routing_enabled);
  const routedRole = (name: string) =>
    !routingOn ? null
      : name === settings?.light_model ? t('route.light')
      : name === (settings?.heavy_model || settings?.model_name) ? t('route.heavy')
      : null;

  const handleStart = async () => {
    setStarting(true); setMsg('');
    try {
      const res = await startOllama();
      if (!res.started) setMsg(res.error || t('set.startError'));
      await refreshOllama();
    } finally { setStarting(false); }
  };

  const handleSaveTemp = async () => {
    setSaving(true); setTempMsg('');
    try {
      await updateSettings({ temperature });
      setSettings((s) => (s ? { ...s, temperature } : s));
      setTempMsg(t('set.tempSaved'));
    } catch {
      setTempMsg(t('set.tempError'));
    } finally { setSaving(false); }
  };

  const selectOllamaModel = async (name: string) => {
    setSaving(true); setMsg('');
    try {
      const s = await updateSettings({ provider: 'ollama', model_name: name });
      setSettings(s);
      setProvider('ollama');
      setMsg(t('set.activeModel', { model: name }));
    } catch {
      setMsg(t('set.modelError'));
    } finally { setSaving(false); }
  };

  const handlePull = async (name: string) => {
    setPulling(name); setPullPct(0); setMsg('');
    const controller = new AbortController();
    pullAbort.current = controller;
    try {
      await pullOllamaModel(name, (p) => {
        if (p.type === 'progress' && p.total) {
          setPullPct(Math.round(((p.completed || 0) / p.total) * 100));
        } else if (p.type === 'error') {
          setMsg(`${t('set.downloadError')}: ${p.message}`);
        }
      }, controller.signal);
      await refreshOllama();
      setMsg(t('set.downloaded', { model: name }));
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setMsg(t('set.downloadError'));
    } finally {
      setPulling(null); setPullPct(0); pullAbort.current = null;
    }
  };

  const handleTestKey = async () => {
    if (!apiKey.trim() && !keyIsStored) return;
    setTesting(true); setTestError(''); setProviderModels([]);
    try {
      const typed = apiKey.trim();
      const res = await testProvider(provider, typed || undefined);
      if (!res.valid) {
        setTestError(res.error || t('set.invalidKey'));
        return;
      }

      setProviderModels(res.models);
      if (res.models.length === 0) setTestError(t('set.noModels'));

      // Store the key the moment it validates. It used to be persisted only
      // when a model was afterwards picked from the list, so replacing an
      // expired key without also re-picking the (already active) model left
      // the old one in place — the panel kept showing the previous key and
      // every request kept failing with a 401.
      if (typed) {
        const s = await updateSettings(cloud ? { [cloud.field]: typed } : {});
        setSettings(s);
        setApiKey('');
        setMsg(t('set.keyStored'));
      }
    } catch {
      setTestError(t('set.testError'));
    } finally { setTesting(false); }
  };

  const selectCloudModel = async (modelId: string) => {
    setSaving(true); setMsg('');
    try {
      const payload: Parameters<typeof updateSettings>[0] = { provider, model_name: modelId };
      // Only send a new key if the user typed one; otherwise keep the stored key intact.
      if (apiKey.trim() && cloud) payload[cloud.field] = apiKey.trim();
      const s = await updateSettings(payload);
      setSettings(s);
      setMsg(t('set.activeModel', { model: modelId }));
    } catch {
      setMsg(t('set.applyError'));
    } finally { setSaving(false); }
  };

  const keyIsStored = Boolean(cloud && settings?.[cloud.isSet]);
  const keyMasked = cloud ? settings?.[cloud.masked] : undefined;

  const grouped: Record<string, OllamaModel[]> = {};
  for (const m of ollamaModels) (grouped[m.tier] ||= []).push(m);
  const notDownloaded = catalog.filter((c) => !c.downloaded);

  return (
    <div>
      <div className="space-y-5">
        {/* Provider */}
        <div>
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-widest text-fg-subtle">
            {t('set.provider')}
          </label>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {PROVIDERS.map((p) => {
              const Icon = p.icon;
              const isActive = provider === p.id;
              const isLive = activeProvider === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => { setProvider(p.id); setTestError(''); setProviderModels([]); setApiKey(''); }}
                  className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2.5 text-xs transition-all ${
                    isActive
                      ? 'border-accent-line bg-accent-soft text-accent-text'
                      : 'border-line bg-muted/40 text-fg-muted hover:border-line-strong'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="font-medium">{p.label}</span>
                  {isLive && (
                    <span className="rounded-full bg-accent-soft px-1.5 text-[9px] font-bold text-accent-text">
                      {t('set.active')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Temperature — not for Anthropic, whose current models reject it. */}
        {provider !== 'anthropic' && (
        <div className="rounded-xl border border-line bg-muted/30 p-3">
          <label className="mb-2 block text-[11px] font-semibold uppercase tracking-widest text-fg-subtle">
            {t('set.temperature')}: {temperature.toFixed(1)}
          </label>
          <input
            type="range" min="0" max="2" step="0.1"
            aria-label={t('set.temperature')}
            value={temperature}
            onChange={(e) => setTemperature(parseFloat(e.target.value))}
            className="w-full accent-accent"
          />
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[9px] text-fg-subtle">{t('set.precise')}</span>
            <button
              onClick={handleSaveTemp}
              disabled={saving}
              className="rounded-lg bg-muted-strong px-3 py-1 text-[11px] font-semibold text-fg hover:bg-line-strong disabled:opacity-50"
            >
              {t('set.save')}
            </button>
          </div>
          {tempMsg && (
            <p className={`mt-1.5 text-[11px] ${tempMsg === t('set.tempSaved') ? 'text-accent-text' : 'text-danger-text'}`}>
              {tempMsg}
            </p>
          )}
        </div>
        )}

        {/* Provider-specific content (animated on switch) */}
        <AnimatePresence mode="wait">
          <motion.div
            key={provider}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >

        {/* Ollama */}
        {provider === 'ollama' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-lg border border-line bg-muted/40 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${ollamaRunning ? 'bg-accent' : 'bg-danger'}`} />
                <span className="text-xs text-fg">
                  {ollamaRunning ? t('set.ollamaRunning') : t('set.ollamaOff')}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button onClick={refreshOllama} className="rounded p-1.5 text-fg-subtle hover:bg-muted-strong hover:text-fg-muted" title={t('set.refresh')}>
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                {!ollamaRunning && (
                  <Button variant="primary" size="sm" className="gap-1.5" onClick={handleStart} disabled={starting}>
                    {starting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Power className="h-3 w-3" />}
                    {t('set.turnOn')}
                  </Button>
                )}
              </div>
            </div>

            {/* Automatic choice first: when it is on, it picks the models, so
                the list below is for reference rather than for choosing. */}
            <ModelRoutingCard
              provider={provider}
              settings={settings}
              models={ollamaModels}
              memoryBytes={memoryBytes}
              onSave={saveRouting}
            />

            {/* Active model — kept near the top, right under the status */}
            {!routingOn && activeProvider === 'ollama' && activeModel && (
              <div className="flex items-center gap-2 rounded-lg border border-accent-line bg-accent-soft px-3 py-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-accent-text" />
                <span className="text-[11px] text-fg-muted">{t('set.activeModelLabel')}</span>
                <span className="ml-auto truncate text-xs font-medium text-accent-text">{activeModel}</span>
              </div>
            )}

            {ollamaRunning && (
              <>
                {routingOn && (
                  <p className="text-[11px] text-fg-subtle">{t('route.listNote')}</p>
                )}
                {TIER_ORDER.map((tier) => {
                  const models = grouped[tier];
                  if (!models?.length) return null;
                  const meta = TIER_META[tier] || TIER_META.unknown;
                  const TierIcon = meta.icon;
                  return (
                    <div key={tier}>
                      <div className={`mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest ${meta.color}`}>
                        <TierIcon className="h-3 w-3" /> {t(meta.key)}
                      </div>
                      <div className="space-y-1">
                        {models.map((m) => {
                          const role = routedRole(m.name);
                          if (routingOn) {
                            return (
                              <div
                                key={m.name}
                                className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-xs ${
                                  role ? 'border-accent-line bg-accent-soft text-accent-text' : 'border-line bg-muted/40 text-fg-muted'
                                }`}
                              >
                                <Server className={`h-3.5 w-3.5 shrink-0 ${role ? 'text-accent-text' : 'text-fg-subtle'}`} />
                                <span className="flex-1 truncate">{m.name}</span>
                                {role && <Badge tone="accent">{role}</Badge>}
                                {m.size > 0 && <span className="text-[11px] text-fg-subtle">{(m.size / 1024 ** 3).toFixed(1)} GB</span>}
                              </div>
                            );
                          }
                          const isActive = activeProvider === 'ollama' && m.name === activeModel;
                          return (
                            <button
                              key={m.name}
                              onClick={() => selectOllamaModel(m.name)}
                              disabled={saving || isActive}
                              className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition-all ${
                                isActive
                                  ? 'border-accent-line bg-accent-soft text-accent-text'
                                  : 'border-line bg-muted/40 text-fg hover:border-line-strong'
                              } disabled:cursor-default`}
                            >
                              <Server className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-accent-text' : 'text-fg-subtle'}`} />
                              <span className="flex-1 truncate">{m.name}</span>
                              {m.size > 0 && <span className="text-[11px] text-fg-subtle">{(m.size / 1024 ** 3).toFixed(1)} GB</span>}
                              {isActive && <Check className="h-3.5 w-3.5 text-accent-text" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {notDownloaded.length > 0 && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-bold uppercase tracking-widest text-fg-subtle">
                      {t('set.download')}
                    </div>
                    <div className="space-y-1">
                      {notDownloaded.map((c) => {
                        const isPulling = pulling === c.name;
                        return (
                          <div key={c.name} className="rounded-lg border border-line bg-muted/30 px-3 py-2 text-xs">
                            <div className="flex items-center gap-2.5">
                              <Server className="h-3.5 w-3.5 shrink-0 text-fg-subtle" />
                              <div className="min-w-0 flex-1">
                                <p className="flex flex-wrap items-center gap-1.5 text-fg">
                                  <span className="truncate">{c.name}</span>
                                  {c.recommended && <Badge tone="accent">{t('set.recommended')}</Badge>}
                                  {c.fits === false && <Badge tone="warning">{t('set.mayNotFit')}</Badge>}
                                </p>
                                <p className="text-[11px] text-fg-subtle">
                                  {c.provider}{c.size_gb > 0 ? ` · ~${c.size_gb} GB` : ''}
                                </p>
                              </div>
                              <button
                                onClick={() => handlePull(c.name)}
                                disabled={!!pulling}
                                className="flex items-center gap-1 rounded-md bg-muted-strong px-2 py-1 text-[11px] font-medium text-fg hover:bg-line-strong disabled:opacity-40"
                              >
                                {isPulling ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                                {isPulling ? `${pullPct}%` : t('set.download')}
                              </button>
                            </div>
                            {isPulling && (
                              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-muted-strong">
                                <div className="h-full bg-accent transition-all" style={{ width: `${pullPct}%` }} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* OpenAI / Anthropic / Gemini */}
        {cloud && (
          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-widest text-fg-subtle">
                {t('set.apiKey', { provider: cloud.name })}
              </label>
              {keyIsStored && (
                <p className="mb-1.5 flex items-center gap-1.5 text-[11px] text-accent-text">
                  <Check className="h-3 w-3" /> {t('set.keyStored')}: <span className="font-mono">{keyMasked}</span>
                </p>
              )}
              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  <KeyRound className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle" />
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={cloud.placeholder}
                    autoComplete="off"
                    aria-label={t('set.apiKey', { provider: cloud.name })}
                    className="w-full rounded-lg border border-line bg-muted py-2 pl-9 pr-3 text-xs text-fg placeholder:text-fg-subtle focus:border-accent-line focus:outline-none"
                  />
                </div>
                <Button variant="primary" size="sm" className="gap-1.5" onClick={handleTestKey} disabled={testing || (!apiKey.trim() && !keyIsStored)}>
                  {testing ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                  {t('set.connect')}
                </Button>
              </div>
              {testError && (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-danger-text">
                  <AlertTriangle className="h-3 w-3" /> {testError}
                </p>
              )}
            </div>

            {providerModels.length > 0 && (
              <div>
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-widest text-fg-subtle">
                  {t('set.availableModels')} ({providerModels.length})
                </div>
                <div className="space-y-1">
                  {providerModels.map((m) => {
                    const isActive = activeProvider === provider && m.id === activeModel;
                    return (
                      <button
                        key={m.id}
                        onClick={() => selectCloudModel(m.id)}
                        disabled={saving || isActive}
                        className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition-all ${
                          isActive
                            ? 'border-accent-line bg-accent-soft text-accent-text'
                            : 'border-line bg-muted/40 text-fg hover:border-line-strong'
                        } disabled:cursor-default`}
                      >
                        <Sparkles className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-accent-text' : 'text-fg-subtle'}`} />
                        <span className="flex-1 truncate">{m.display_name || m.id}</span>
                        {isActive && <Check className="h-3.5 w-3.5 text-accent-text" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

          </motion.div>
        </AnimatePresence>

        {msg && (
          <p className={`text-xs ${msg.toLowerCase().includes('error') ? 'text-danger-text' : 'text-accent-text'}`}>
            {msg}
          </p>
        )}
      </div>
    </div>
  );
}
