/**
 * Automatic model routing: which local model answered, why, and whether the
 * two chosen models fit in memory together. Pure, so it is tested without a
 * browser. The rules themselves live in the API (`agent/routing.py`).
 */

import type { OllamaModel } from './types';

const GB = 1024 ** 3;

/** A model this size or larger is "big": two of them do not share 24 GB. */
export const BIG_MODEL_GB = 9;
/** Share of memory a model can use; the same figure the API uses to say what fits. */
const USABLE_MEMORY_SHARE = 0.67;
/** Room for the context cache beside the weights, per model. */
const CONTEXT_OVERHEAD_GB = 2;

export interface RoutingFit {
  /** Sizes in GB, or null when the model list does not say. */
  lightGb: number | null;
  heavyGb: number | null;
  totalGb: number | null;
  /** True when the two together are unlikely to fit at once. */
  tooBig: boolean;
}

function sizeGb(models: OllamaModel[], name: string): number | null {
  const found = models.find((m) => m.name === name);
  return found && found.size > 0 ? Math.round((found.size / GB) * 10) / 10 : null;
}

/**
 * Whether the light and the heavy model fit in memory together.
 *
 * With the machine's memory known: their sizes plus a context cache each must
 * stay within the share a model can use. Always: two models of 9 GB or more
 * are too many for a 24 GB machine, memory known or not.
 */
export function routingFit(
  models: OllamaModel[],
  light: string,
  heavy: string,
  memoryBytes?: number | null,
): RoutingFit {
  const lightGb = light ? sizeGb(models, light) : null;
  const heavyGb = heavy ? sizeGb(models, heavy) : null;
  const totalGb = lightGb != null && heavyGb != null ? Math.round((lightGb + heavyGb) * 10) / 10 : null;
  let tooBig = false;
  if (light && heavy && light !== heavy && lightGb != null && heavyGb != null) {
    const bothBig = lightGb >= BIG_MODEL_GB && heavyGb >= BIG_MODEL_GB;
    const overMemory =
      memoryBytes != null && memoryBytes > 0 &&
      (totalGb ?? 0) + 2 * CONTEXT_OVERHEAD_GB > (memoryBytes / GB) * USABLE_MEMORY_SHARE;
    tooBig = bothBig || overMemory;
  }
  return { lightGb, heavyGb, totalGb, tooBig };
}

/** Route reasons the interface can name; anything else reads as `other`. */
const KNOWN_REASONS = [
  'simple', 'attachments', 'project', 'follow_up', 'code', 'long', 'multi_step',
  'keyword', 'long_chat', 'no_light_model', 'escalated', 'routine', 'a2a', 'title',
] as const;

/**
 * The translation key for a route reason, and its detail. The API sends a code
 * such as `keyword:compara` or `escalated:error`; the detail is the part after
 * the colon (the matched word, or what made the turn escalate).
 */
export function routeReasonKey(reason: string | null | undefined): { key: string; detail: string } | null {
  if (!reason) return null;
  const [code, ...rest] = reason.split(':');
  const detail = rest.join(':');
  if (code === 'escalated') {
    return { key: detail === 'plan' || detail === 'error' ? `route.reason.escalated.${detail}` : 'route.reason.escalated', detail };
  }
  const known = (KNOWN_REASONS as readonly string[]).includes(code);
  return { key: `route.reason.${known ? code : 'other'}`, detail: known ? detail : reason };
}

/** The title shown over the model name under a reply: which model, and why. */
export function modelTitle(
  t: (key: string, vars?: Record<string, string | number>) => string,
  model: string,
  reason?: string | null,
): string {
  const why = routeReasonKey(reason);
  if (!why) return t('route.answeredBy', { model });
  return `${t('route.answeredBy', { model })} · ${t(why.key, { detail: why.detail })}`;
}

/** A number as the reader writes it: "2.1" in English, "2,1" in Spanish (seconds, GB). */
export function formatDecimal(value: number, lang: 'en' | 'es'): string {
  return value.toLocaleString(lang === 'es' ? 'es-ES' : 'en-GB', { maximumFractionDigits: 1 });
}
