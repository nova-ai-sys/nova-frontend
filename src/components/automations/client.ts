import {
  ApiError,
  createScheduledTask,
  getScheduledTasks,
  getTaskExecutionLogs,
  isUnavailable,
  runScheduledTask,
  updateScheduledTask,
} from '@/lib/api';
import type { AutomationTemplate, Schedule, ScheduledTask, TaskExecution } from '@/lib/types';

/**
 * What this screen asks of the scheduler API, in its own words, on top of
 * `lib/api`. `lang` is the interface's language: the API writes the schedule
 * sentence and the reason a run failed in it.
 */

/** A task as the API returns it. */
export type AutomationTask = ScheduledTask;

/** A run as the API returns it, with the plain-language outcome. */
export type AutomationRun = TaskExecution;

export interface AutomationPayload {
  name: string;
  prompt: string;
  /** Left out when an automation keeps a schedule this screen cannot edit. */
  schedule?: Schedule;
  timezone?: string;
}

export async function listAutomations(lang?: string): Promise<AutomationTask[]> {
  return (await getScheduledTasks(lang)).tasks ?? [];
}

/** Create an automation, or update the one with `id`. */
export function saveAutomation(id: string | null, payload: AutomationPayload, lang?: string): Promise<AutomationTask> {
  return id ? updateScheduledTask(id, payload, lang) : createScheduledTask({ ...payload, enabled: true }, lang);
}

export function setAutomationEnabled(id: string, enabled: boolean, lang?: string): Promise<AutomationTask> {
  return updateScheduledTask(id, { enabled }, lang);
}

/** Run an automation once, now, without changing its schedule. */
export async function runAutomationNow(id: string): Promise<void> {
  await runScheduledTask(id);
}

/**
 * Why "Run now" did not start:
 * - `unsupported`: this API has no way to run on demand (the route is missing);
 * - `running`: the automation is already running;
 * - `gone`: the automation no longer exists;
 * - `offline`: NOVA is not answering;
 * - `failed`: anything else.
 */
export type RunFailure = 'unsupported' | 'running' | 'gone' | 'offline' | 'failed';

export function runFailure(err: unknown): RunFailure {
  if (err instanceof ApiError) {
    if (err.status === 409) return 'running';
    if (err.status === 405 || err.status === 501) return 'unsupported';
    // A missing route answers a bare "Not Found"; a missing task says which.
    if (err.status === 404) return !err.message || err.message === 'Not Found' ? 'unsupported' : 'gone';
  }
  return isUnavailable(err) ? 'offline' : 'failed';
}

/** The latest runs of an automation, newest first. */
export async function listRuns(id: string, lang: string, limit = 10): Promise<AutomationRun[]> {
  return (await getTaskExecutionLogs(id, { limit, lang })).executions ?? [];
}

/** The services a template needs: one, or none. */
export function requiredServices(template: Pick<AutomationTemplate, 'requires'>): string[] {
  return template.requires ? [template.requires] : [];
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
