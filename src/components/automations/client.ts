import {
  ApiError,
  createScheduledTask,
  getScheduledTasks,
  isUnavailable,
  updateScheduledTask,
} from '@/lib/api';
import type { AutomationTemplate, Schedule, ScheduledTask, TaskExecution } from '@/lib/types';

/**
 * What this screen needs from the scheduler API on top of `lib/api`: the
 * fields the shared types do not carry yet, the two calls the shared client
 * does not have (run now, history in the interface's language) and a reading
 * of the failures the older scheduler functions throw as plain `Error`s.
 */

const API_BASE = import.meta.env.VITE_API_URL || '';

/** A task as the API returns it, with its time zone. */
export type AutomationTask = ScheduledTask & { timezone?: string | null };

/** A run as the API returns it, with the plain-language outcome. */
export interface AutomationRun extends TaskExecution {
  /** `true`/`false` once the run has ended, `null` while it is running. */
  succeeded?: boolean | null;
  /** The answer, shortened for a list. */
  result?: string | null;
  /** Why it failed, in plain words. */
  failure_reason?: string | null;
}

export interface AutomationPayload {
  name: string;
  prompt: string;
  /** Left out when an automation keeps a schedule this screen cannot edit. */
  schedule?: Schedule;
  timezone?: string;
}

const DOWN = /^API error (404|405|501|502|503|504)\b/;

/**
 * Whether a failure means "the API is not there (yet)". The scheduler functions
 * in `lib/api` throw `Error("API error 503")`, which `isUnavailable` alone
 * does not recognise.
 */
export function unavailable(err: unknown): boolean {
  if (isUnavailable(err)) return true;
  return err instanceof Error && !(err instanceof ApiError) && DOWN.test(err.message);
}

function detailText(detail: unknown): string {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    // A validation error: one entry per field, each with a `msg`.
    return detail
      .map((item) => (item && typeof item === 'object' && 'msg' in item ? String((item as { msg: unknown }).msg) : ''))
      .map((msg) => msg.replace(/^Value error,\s*/i, ''))
      .filter(Boolean)
      .join(' ');
  }
  return '';
}

/** The API's own explanation of a failure when it gave one, else `fallback`. */
export function failureText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message || fallback;
  if (err instanceof Error) {
    const match = /^Failed to (?:create|update) task: ([\s\S]+)$/.exec(err.message);
    if (match) {
      try {
        return detailText((JSON.parse(match[1]) as { detail?: unknown }).detail) || fallback;
      } catch {
        return fallback;
      }
    }
  }
  return fallback;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}/api/v1${path}`, init);
  if (!res.ok) {
    let detail = '';
    try {
      detail = detailText(((await res.json()) as { detail?: unknown }).detail);
    } catch {
      /* not JSON — the status is all there is */
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export async function listAutomations(): Promise<AutomationTask[]> {
  return (await getScheduledTasks()).tasks ?? [];
}

/** Create an automation, or update the one with `id`. */
export function saveAutomation(id: string | null, payload: AutomationPayload): Promise<AutomationTask> {
  // Through a variable: `timezone` is accepted by the API but not yet in the shared type.
  const body = { ...payload };
  return id ? updateScheduledTask(id, body) : createScheduledTask({ ...body, enabled: true });
}

export function setAutomationEnabled(id: string, enabled: boolean): Promise<AutomationTask> {
  return updateScheduledTask(id, { enabled });
}

/** Run an automation once, now, without changing its schedule. */
export async function runAutomationNow(id: string): Promise<void> {
  await call<unknown>(`/scheduler/tasks/${encodeURIComponent(id)}/run`, { method: 'POST' });
}

/** The latest runs of an automation, newest first. */
export async function listRuns(id: string, lang: string, limit = 10): Promise<AutomationRun[]> {
  const params = new URLSearchParams({ limit: String(limit), lang });
  const data = await call<{ executions?: AutomationRun[] }>(
    `/scheduler/tasks/${encodeURIComponent(id)}/logs?${params.toString()}`,
  );
  return data.executions ?? [];
}

/** The services a template needs. The API sends one name or none; the shared type says a list. */
export function requiredServices(template: Pick<AutomationTemplate, 'requires'>): string[] {
  const requires = template.requires as unknown;
  if (Array.isArray(requires)) return requires.filter((r): r is string => typeof r === 'string' && r !== '');
  return typeof requires === 'string' && requires ? [requires] : [];
}

/** Which services are connected, and what to call each one. `connected: null` = not known. */
export interface ServiceInfo {
  connected: Set<string> | null;
  labels: Record<string, string>;
}

/** The display names of the services a template needs that are not connected. */
export function missingServices(template: AutomationTemplate, services: ServiceInfo): string[] {
  const { connected, labels } = services;
  if (!connected) return [];
  return requiredServices(template)
    .filter((service) => !connected.has(service))
    .map((service) => labels[service] ?? service.charAt(0).toUpperCase() + service.slice(1));
}

/** Whether a run worked: `true`, `false`, or `null` while it is still going. */
export function runOutcome(run: AutomationRun): boolean | null {
  if (typeof run.succeeded === 'boolean') return run.succeeded;
  if (run.status === 'success') return true;
  if (run.status === 'running') return null;
  return false;
}
