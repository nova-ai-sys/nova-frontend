import type { AutomationTemplate, BrainGraph, BrainSearchResult, BrainStatus, DeviceFlowStart, DeviceFlowStatus, Note, NoteSummary, ParsedAutomation, Project, ProjectDocument, RemoteFile, Review, Schedule, AuthorizeUrlResponse, ConnectionListResponse, GitHubManifestResponse, HistoryResponse, OllamaCatalogModel, OllamaModel, OllamaStatus, PendingAction, ProviderTestResult, PullProgress, ScheduledTask, ScheduledTaskListResponse, SessionSummary, SettingsData, StreamEvent, StreamReplanEvent, StreamTaskEndEvent, StreamTaskRetryEvent, SystemMetrics, TaskExecutionListResponse, ToolInfo } from './types';

const API_BASE = import.meta.env.VITE_API_URL || '';

/* ── Errors ───────────────────────────────────────────────── */

/** A response the API answered with an error status. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * Whether a failure means "this endpoint is not there" rather than "this
 * request was wrong": the API is down, still starting, or older than the
 * interface. Screens use it to fall back to an empty state instead of an error.
 */
export function isUnavailable(err: unknown): boolean {
  if (err instanceof ApiError) return [404, 405, 501, 502, 503, 504].includes(err.status);
  // `fetch` rejects with a TypeError when the network itself fails.
  return err instanceof TypeError;
}

/** The message worth showing for a failure. */
export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError && err.message ? err.message : fallback;
}

/** JSON request against `/api/v1`. Throws `ApiError` with the API's `detail`. */
async function request<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(`${API_BASE}/api/v1${path}`, {
    ...rest,
    ...(json !== undefined
      ? { headers: { 'Content-Type': 'application/json', ...rest.headers }, body: JSON.stringify(json) }
      : {}),
  });
  if (!res.ok) {
    let detail = '';
    try {
      const body = (await res.json()) as { detail?: unknown };
      detail = typeof body.detail === 'string' ? body.detail : '';
    } catch {
      /* not JSON — the status is all there is */
    }
    throw new ApiError(res.status, detail);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

function query(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export async function listSessions(): Promise<SessionSummary[]> {
  const res = await fetch(`${API_BASE}/api/v1/chat/history`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  const data = (await res.json()) as { sessions: SessionSummary[] };
  return data.sessions;
}

export async function getHistory(
  sessionId: string
): Promise<HistoryResponse> {
  const res = await fetch(`${API_BASE}/api/v1/chat/history/${sessionId}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json() as Promise<HistoryResponse>;
}

/**
 * Cancel the in-flight generation for a session.
 *
 * Aborting the fetch only closes our end of the stream — the backend task is
 * detached on purpose, so it has to be cancelled explicitly.
 */
export async function stopGeneration(sessionId: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/chat/stop/${sessionId}`, {
      method: 'POST',
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Delete a chat. With `forget`, NOVA also deletes the conversation note and
 * the memories it derived from it.
 */
export async function deleteChat(sessionId: string, forget: boolean): Promise<void> {
  await request(`/chat/history/${encodeURIComponent(sessionId)}${query({ forget })}`, { method: 'DELETE' });
}

/* ── Server-sent events ───────────────────────────────────── */

/**
 * Read a `text/event-stream` body and hand each `data:` payload, parsed as
 * JSON, to `onData`. Events may arrive split across chunks or several to a
 * chunk; malformed payloads are skipped without ending the stream; a last
 * event without a trailing newline is still delivered.
 */
export async function readSse(res: Response, onData: (data: unknown) => void): Promise<void> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const handle = (line: string) => {
    if (!line.startsWith('data: ')) return;
    let data: unknown;
    try {
      data = JSON.parse(line.slice(6));
    } catch {
      return; // malformed event: skip it, keep the stream
    }
    onData(data);
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    lines.forEach(handle);
  }
  buffer += decoder.decode();
  if (buffer) handle(buffer);
}

/* ── Streaming chat ───────────────────────────────────────── */

export async function sendMessageStream(
  sessionId: string,
  message: string,
  callbacks: {
    onPlan?: (tasks: Array<{ id: string; skill: string; goal: string; depends_on: string[]; agent?: string | null }>) => void;
    onTaskStart?: (task: { id: string; agent: string; skill: string; goal: string }) => void;
    onTaskEnd?: (task: StreamTaskEndEvent) => void;
    onTaskRetry?: (event: StreamTaskRetryEvent) => void;
    onReplan?: (event: StreamReplanEvent) => void;
    onToken: (token: string) => void;
    onToolStart: (name: string, taskId?: string) => void;
    onToolEnd: (tool: { name: string; result: string }, taskId?: string) => void;
    onDone: (data: {
      response: string;
      tools_used: ToolInfo[];
      token_usage: Record<string, unknown> | null;
      total_tokens: number;
      iteration_count: number;
      elapsed_seconds: number;
      cancelled?: boolean;
    }) => void;
    onError: (message: string) => void;
    onStatus?: (message: string) => void;
    onCancelled?: () => void;
  },
  signal?: AbortSignal,
  options?: { projectId?: string | null },
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/v1/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      session_id: sessionId,
      ...(options?.projectId ? { project_id: options.projectId } : {}),
    }),
    signal,
  });

  if (!res.ok) {
    const detail = await res.text();
    callbacks.onError(`API error ${res.status}: ${detail}`);
    return;
  }

  await readSse(res, (data) => {
    const event = data as StreamEvent;
    switch (event.type) {
      case 'plan':
        callbacks.onPlan?.(event.tasks);
        break;
      case 'token':
        callbacks.onToken(event.content);
        break;
      case 'task_start':
        callbacks.onTaskStart?.(event);
        break;
      case 'task_end':
        callbacks.onTaskEnd?.(event);
        break;
      case 'task_retry':
        callbacks.onTaskRetry?.(event);
        break;
      case 'replan':
        callbacks.onReplan?.(event);
        break;
      case 'tool_start':
        callbacks.onToolStart(event.name, event.task_id);
        break;
      case 'tool_end':
        callbacks.onToolEnd({ name: event.name, result: event.result }, event.task_id);
        break;
      case 'done':
        callbacks.onDone(event);
        break;
      case 'error':
        callbacks.onError(event.message);
        break;
      case 'status':
        callbacks.onStatus?.(event.message);
        break;
      case 'cancelled':
        callbacks.onCancelled?.();
        break;
    }
  });
}

/* ── Title generation ─────────────────────────────────────── */

export async function generateTitle(message: string): Promise<string> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/chat/title`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });
    if (!res.ok) return message.slice(0, 50);
    const data = (await res.json()) as { title: string };
    return data.title;
  } catch {
    return message.slice(0, 50) + (message.length > 50 ? '…' : '');
  }
}

/* ── Settings ─────────────────────────────────────────────── */

export async function getSettings(): Promise<SettingsData> {
  const res = await fetch(`${API_BASE}/api/v1/settings`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json() as Promise<SettingsData>;
}

export async function updateSettings(
  data: {
    provider?: string;
    model_name?: string;
    temperature?: number;
    ollama_base_url?: string;
    openai_api_key?: string;
    anthropic_api_key?: string;
  },
): Promise<SettingsData> {
  const res = await fetch(`${API_BASE}/api/v1/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`API error ${res.status}: ${detail}`);
  }
  return res.json() as Promise<SettingsData>;
}

/* ── Ollama models ────────────────────────────────────────── */

export async function fetchOllamaModels(): Promise<OllamaModel[]> {
  const res = await fetch(`${API_BASE}/api/v1/ollama/models`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  const data = (await res.json()) as { models: OllamaModel[] };
  return data.models;
}

export async function getOllamaStatus(): Promise<OllamaStatus> {
  const res = await fetch(`${API_BASE}/api/v1/ollama/status`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json() as Promise<OllamaStatus>;
}

export async function startOllama(): Promise<{ started: boolean; already_running: boolean; error: string | null }> {
  const res = await fetch(`${API_BASE}/api/v1/ollama/start`, { method: 'POST' });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function getOllamaCatalog(): Promise<OllamaCatalogModel[]> {
  const res = await fetch(`${API_BASE}/api/v1/ollama/catalog`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  const data = (await res.json()) as { models: OllamaCatalogModel[] };
  return data.models;
}

export async function testProvider(provider: string, apiKey?: string): Promise<ProviderTestResult> {
  const res = await fetch(`${API_BASE}/api/v1/providers/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider, api_key: apiKey }),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`API error ${res.status}: ${detail}`);
  }
  return res.json() as Promise<ProviderTestResult>;
}

/** Download an Ollama model, invoking onProgress for each SSE event. */
export async function pullOllamaModel(
  model: string,
  onProgress: (p: PullProgress) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/v1/ollama/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`API error ${res.status}`);

  await readSse(res, (data) => onProgress(data as PullProgress));
}

/* ── Host resource metrics ────────────────────────────────── */

/** One CPU / RAM / GPU sample from the machine running the API. */
export async function getSystemMetrics(signal?: AbortSignal): Promise<SystemMetrics> {
  const res = await fetch(`${API_BASE}/api/v1/system/metrics`, { signal });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json() as Promise<SystemMetrics>;
}

/* ── Scheduler ────────────────────────────────────────────── */

export async function getScheduledTasks(): Promise<ScheduledTaskListResponse> {
  const res = await fetch(`${API_BASE}/api/v1/scheduler/tasks`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json() as Promise<ScheduledTaskListResponse>;
}

export async function createScheduledTask(data: {
  name: string;
  prompt: string;
  /** The old trigger fields; leave them out when sending a `schedule`. */
  trigger_type?: string;
  trigger_args?: Record<string, unknown>;
  /** The schedule in plain terms (see `Schedule`). */
  schedule?: Schedule;
  enabled?: boolean;
}): Promise<ScheduledTask> {
  const res = await fetch(`${API_BASE}/api/v1/scheduler/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Failed to create task: ${detail}`);
  }
  return res.json() as Promise<ScheduledTask>;
}

export async function updateScheduledTask(
  id: string,
  data: Record<string, unknown>,
): Promise<ScheduledTask> {
  const res = await fetch(`${API_BASE}/api/v1/scheduler/tasks/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Failed to update task: ${detail}`);
  }
  return res.json() as Promise<ScheduledTask>;
}

export async function deleteScheduledTask(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/v1/scheduler/tasks/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`API error ${res.status}`);
}

export async function getTaskExecutionLogs(
  taskId: string,
  limit = 20,
  offset = 0,
): Promise<TaskExecutionListResponse> {
  const res = await fetch(
    `${API_BASE}/api/v1/scheduler/tasks/${taskId}/logs?limit=${limit}&offset=${offset}`,
  );
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json() as Promise<TaskExecutionListResponse>;
}

/* ── External service connections ─────────────────────────── */

export async function getConnections(): Promise<ConnectionListResponse> {
  const res = await fetch(`${API_BASE}/api/v1/connections`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json() as Promise<ConnectionListResponse>;
}

/**
 * Ask the backend for a provider's authorization URL.
 *
 * `lang` travels with the OAuth state so the callback page the popup lands on
 * is rendered in the same language as the UI.
 */
export async function getAuthorizeUrl(
  provider: string,
  lang = 'en',
): Promise<AuthorizeUrlResponse> {
  const res = await fetch(
    `${API_BASE}/api/v1/connections/${provider}/authorize?lang=${lang}`,
    { method: 'POST' },
  );
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(detail || `API error ${res.status}`);
  }
  return res.json() as Promise<AuthorizeUrlResponse>;
}

export async function disconnectProvider(provider: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/v1/connections/${provider}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`API error ${res.status}`);
}

/** Register the OAuth application credentials for a provider. */
export async function saveProviderCredentials(
  provider: string,
  data: { client_id: string; client_secret: string; tenant_id?: string },
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/v1/connections/${provider}/credentials`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(detail || `API error ${res.status}`);
  }
}

/** Fetch the GitHub App manifest the setup popup has to submit. */
export async function getGitHubManifest(
  name: string,
  org?: string,
  lang = 'en',
): Promise<GitHubManifestResponse> {
  const params = new URLSearchParams({ name, lang });
  if (org) params.set('org', org);
  const res = await fetch(
    `${API_BASE}/api/v1/connections/github/setup/manifest?${params}`,
    { method: 'POST' },
  );
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(detail || `API error ${res.status}`);
  }
  return res.json() as Promise<GitHubManifestResponse>;
}

/* ── Pending actions ──────────────────────────────────────── */

export async function listPendingActions(): Promise<PendingAction[]> {
  const res = await fetch(`${API_BASE}/api/v1/actions`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  const data = (await res.json()) as { actions: PendingAction[] };
  return data.actions;
}

async function resolveAction(id: string, verb: 'confirm' | 'cancel'): Promise<PendingAction> {
  const res = await fetch(`${API_BASE}/api/v1/actions/${encodeURIComponent(id)}/${verb}`, {
    method: 'POST',
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.detail ?? `API error ${res.status}`);
  }
  return res.json() as Promise<PendingAction>;
}

export const confirmAction = (id: string) => resolveAction(id, 'confirm');
export const cancelAction = (id: string) => resolveAction(id, 'cancel');

/* ── Projects ─────────────────────────────────────────────── */

export async function listProjects(): Promise<Project[]> {
  return (await request<{ projects: Project[] }>('/projects')).projects;
}

export const createProject = (data: { name: string; color?: string | null }) =>
  request<Project>('/projects', { method: 'POST', json: data });

export const updateProject = (
  id: string,
  data: { name?: string; color?: string | null; instructions?: string },
) => request<Project>(`/projects/${encodeURIComponent(id)}`, { method: 'PATCH', json: data });

/** With `forget`, the project's area of the brain is deleted too. */
export const deleteProject = (id: string, forget: boolean) =>
  request<{ deleted: boolean }>(`/projects/${encodeURIComponent(id)}${query({ forget })}`, { method: 'DELETE' });

/** Put a chat in a project, or take it out with `null`. */
export const setChatProject = (sessionId: string, projectId: string | null) =>
  request<{ session_id: string; project_id: string | null }>(
    `/chat/history/${encodeURIComponent(sessionId)}/project`,
    { method: 'PUT', json: { project_id: projectId } },
  );

/* ── Project documents ────────────────────────────────────── */

export async function listProjectDocuments(projectId: string): Promise<ProjectDocument[]> {
  const data = await request<{ documents: ProjectDocument[] }>(
    `/projects/${encodeURIComponent(projectId)}/documents`,
  );
  return data.documents;
}

export function uploadProjectDocument(projectId: string, file: File): Promise<ProjectDocument> {
  const form = new FormData();
  form.append('file', file);
  return request<ProjectDocument>(`/projects/${encodeURIComponent(projectId)}/documents`, {
    method: 'POST',
    body: form,
  });
}

/** Add a file that stays in Google Drive or OneDrive: NOVA keeps a reference, not a copy. */
export const addRemoteProjectDocument = (
  projectId: string,
  provider: 'google' | 'microsoft',
  fileId: string,
) =>
  request<ProjectDocument>(`/projects/${encodeURIComponent(projectId)}/documents/remote`, {
    method: 'POST',
    json: { provider, file_id: fileId },
  });

export const deleteProjectDocument = (projectId: string, documentId: string) =>
  request<{ deleted: boolean }>(
    `/projects/${encodeURIComponent(projectId)}/documents/${encodeURIComponent(documentId)}`,
    { method: 'DELETE' },
  );

export async function listRemoteFiles(
  provider: 'google' | 'microsoft',
  q: string,
  signal?: AbortSignal,
): Promise<RemoteFile[]> {
  const data = await request<{ files: RemoteFile[] }>(`/connections/${provider}/files${query({ q })}`, { signal });
  return data.files;
}

/* ── Brain ────────────────────────────────────────────────── */

export async function listNotes(filter: { project?: string | null; type?: string | null } = {}): Promise<NoteSummary[]> {
  return (await request<{ notes: NoteSummary[] }>(`/brain/notes${query(filter)}`)).notes;
}

export const getNote = (path: string) => request<Note>(`/brain/note${query({ path })}`);

/**
 * Write a note. Send the `mtime` the note was read with: the API answers 409
 * when the file changed on disk in the meantime. Omit it to create a note.
 */
export const saveNote = (data: { path: string; body: string; meta?: Record<string, unknown>; mtime?: string }) =>
  request<Note>('/brain/note', { method: 'PUT', json: data });

export const renameNote = (path: string, newPath: string) =>
  request<Note>('/brain/note/rename', { method: 'POST', json: { path, new_path: newPath } });

export const deleteNote = (path: string) =>
  request<{ deleted: boolean }>(`/brain/note${query({ path })}`, { method: 'DELETE' });

export const getBrainGraph = (project?: string | null) =>
  request<BrainGraph>(`/brain/graph${query({ project })}`);

export async function searchBrain(
  q: string,
  options: { project?: string | null; limit?: number; signal?: AbortSignal } = {},
): Promise<BrainSearchResult[]> {
  const data = await request<{ results: BrainSearchResult[] }>(
    `/brain/search${query({ q, project: options.project, limit: options.limit })}`,
    { signal: options.signal },
  );
  return data.results;
}

export const reindexBrain = () => request<{ notes: number }>('/brain/reindex', { method: 'POST' });

export const getBrainStatus = () => request<BrainStatus>('/brain/status');

/* ── Review panel ─────────────────────────────────────────── */

export const listReviews = (status: 'open' | 'resolved' | 'dismissed' = 'open') =>
  request<{ reviews: Review[]; open: number }>(`/brain/reviews${query({ status })}`);

export const resolveReview = (id: string, comment: string) =>
  request<Review>(`/brain/reviews/${encodeURIComponent(id)}/resolve`, { method: 'POST', json: { comment } });

export const dismissReview = (id: string) =>
  request<Review>(`/brain/reviews/${encodeURIComponent(id)}/dismiss`, { method: 'POST' });

export const scanReviews = () => request<{ started: boolean }>('/brain/reviews/scan', { method: 'POST' });

/* ── One-click sign-in ────────────────────────────────────── */

export const startGitHubDeviceFlow = () =>
  request<DeviceFlowStart>('/connections/github/device', { method: 'POST' });

export async function getGitHubDeviceStatus(): Promise<DeviceFlowStatus> {
  return (await request<{ status: DeviceFlowStatus }>('/connections/github/device/status')).status;
}

/* ── Automations ──────────────────────────────────────────── */

/** Turn a description into a schedule. Nothing is created: the interface confirms first. */
export const parseAutomation = (text: string, timezone: string) =>
  request<ParsedAutomation>('/scheduler/parse', { method: 'POST', json: { text, timezone } });

/** Ready-made automations, in the interface's language. */
export async function getAutomationTemplates(lang: string): Promise<AutomationTemplate[]> {
  const data = await request<{ templates: AutomationTemplate[] }>(`/scheduler/templates${query({ lang })}`);
  return data.templates;
}
