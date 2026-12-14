import type { DriveImport, DrivePage, DrivePlace, LinkedFolder } from './types';
import type { AutomationTemplate, BrainGraph, BrainSearchResult, BrainStatus, DeviceFlowStart, DeviceFlowStatusResponse, Note, NoteSummary, ParsedAutomation, Project, ProjectDocument, RemoteFile, Review, Schedule, AuthorizeUrlResponse, ConnectionListResponse, HistoryResponse, InboxListResponse, OllamaCatalogModel, OllamaModel, OllamaStatus, PendingAction, ProviderTestResult, PullProgress, RecheckResult, ScheduledTask, ScheduledTaskListResponse, SessionSummary, SettingsData, StreamEvent, StreamReplanEvent, StreamTaskEndEvent, StreamTaskRetryEvent, SystemMetrics, TaskExecutionListResponse, ToolInfo } from './types';

const API_BASE = import.meta.env.VITE_API_URL || '';

/* ── Errors ───────────────────────────────────────────────── */

/** A response the API answered with an error status. */
export class ApiError extends Error {
  readonly status: number;
  /** The API's machine-readable reason, when it gives one (e.g. `"no_schedule"`). */
  readonly code?: string;

  constructor(status: number, detail: string, code?: string) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    if (code) this.code = code;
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

/**
 * The sentence in an error body's `detail`: a string, a validation error (one
 * entry per field, each with a `msg`), or an object carrying a `message`.
 */
function detailText(detail: unknown): string {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => (item && typeof item === 'object' && 'msg' in item ? String((item as { msg: unknown }).msg) : ''))
      .map((msg) => msg.replace(/^Value error,\s*/i, ''))
      .filter(Boolean)
      .join(' ');
  }
  if (detail && typeof detail === 'object') {
    const message = (detail as { message?: unknown }).message;
    return typeof message === 'string' ? message : '';
  }
  return '';
}

/** Turn an error response into the `ApiError` every caller can rely on. */
async function apiError(res: Response): Promise<ApiError> {
  let detail = '';
  let code: string | undefined;
  try {
    const body = (await res.json()) as { detail?: unknown; code?: unknown } | null;
    detail = detailText(body?.detail);
    const nested = body?.detail && typeof body.detail === 'object' ? (body.detail as { code?: unknown }).code : undefined;
    const found = body?.code ?? nested;
    if (typeof found === 'string' && found) code = found;
  } catch {
    /* not JSON — the status is all there is */
  }
  return new ApiError(res.status, detail, code);
}

/** `fetch` against `/api/v1` that throws `ApiError` for an error status. */
async function send(path: string, init?: RequestInit & { json?: unknown }): Promise<Response> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(`${API_BASE}/api/v1${path}`, {
    ...rest,
    ...(json !== undefined
      ? { headers: { 'Content-Type': 'application/json', ...rest.headers }, body: JSON.stringify(json) }
      : {}),
  });
  if (!res.ok) throw await apiError(res);
  return res;
}

/** JSON request against `/api/v1`. Throws `ApiError` with the API's `detail`. */
async function request<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await send(path, init);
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
  return (await request<{ sessions: SessionSummary[] }>('/chat/history')).sessions;
}

export const getHistory = (sessionId: string) =>
  request<HistoryResponse>(`/chat/history/${encodeURIComponent(sessionId)}`);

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
    onReasoning?: (text: string) => void;
    onReset?: (answer: string, reasoning: string) => void;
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
      model?: string;
      route_reason?: string;
      reasoning?: string;
      reasoning_seconds?: number | null;
    }) => void;
    onError: (message: string) => void;
    onStatus?: (message: string) => void;
    onCancelled?: () => void;
  },
  signal?: AbortSignal,
  options?: { projectId?: string | null; editFrom?: number | null },
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/v1/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      session_id: sessionId,
      ...(options?.projectId ? { project_id: options.projectId } : {}),
      // An edited message replaces the user message at this position.
      ...(typeof options?.editFrom === 'number' ? { edit_from: options.editFrom } : {}),
    }),
    signal,
  });

  if (!res.ok) {
    const body = await res.text();
    // The sentence the API gave, when it gave one, not its JSON envelope.
    let detail = '';
    try {
      detail = detailText((JSON.parse(body) as { detail?: unknown } | null)?.detail);
    } catch {
      /* not JSON */
    }
    callbacks.onError(detail || `API error ${res.status}: ${body}`);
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
      case 'reasoning':
        callbacks.onReasoning?.(event.content);
        break;
      case 'reset':
        callbacks.onReset?.(event.content, event.reasoning);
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

export const getSettings = () => request<SettingsData>('/settings');

export const updateSettings = (data: {
  provider?: string;
  model_name?: string;
  temperature?: number;
  ollama_base_url?: string;
  openai_api_key?: string;
  anthropic_api_key?: string;
  gemini_api_key?: string;
  routing_enabled?: boolean;
  light_model?: string;
  heavy_model?: string;
}) => request<SettingsData>('/settings', { method: 'PUT', json: data });

/* ── Ollama models ────────────────────────────────────────── */

export async function fetchOllamaModels(): Promise<OllamaModel[]> {
  return (await request<{ models: OllamaModel[] }>('/ollama/models')).models;
}

export const getOllamaStatus = () => request<OllamaStatus>('/ollama/status');

export const startOllama = () =>
  request<{ started: boolean; already_running: boolean; error: string | null }>('/ollama/start', { method: 'POST' });

export async function getOllamaCatalog(): Promise<OllamaCatalogModel[]> {
  return (await request<{ models: OllamaCatalogModel[] }>('/ollama/catalog')).models;
}

export const testProvider = (provider: string, apiKey?: string) =>
  request<ProviderTestResult>('/providers/test', { method: 'POST', json: { provider, api_key: apiKey } });

/** Download an Ollama model, invoking onProgress for each SSE event. */
export async function pullOllamaModel(
  model: string,
  onProgress: (p: PullProgress) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await send('/ollama/pull', { method: 'POST', json: { model }, signal });
  if (!res.body) throw new ApiError(res.status, '');

  await readSse(res, (data) => onProgress(data as PullProgress));
}

/* ── Host resource metrics ────────────────────────────────── */

/** One CPU / RAM / GPU sample from the machine running the API. */
export const getSystemMetrics = (signal?: AbortSignal) => request<SystemMetrics>('/system/metrics', { signal });

/* ── Scheduler ────────────────────────────────────────────── */

/** `lang` chooses the language of each task's `human` sentence. */
export const getScheduledTasks = (lang?: string) =>
  request<ScheduledTaskListResponse>(`/scheduler/tasks${query({ lang })}`);

export const createScheduledTask = (
  data: {
    name: string;
    prompt: string;
    /** The old trigger fields; leave them out when sending a `schedule`. */
    trigger_type?: string;
    trigger_args?: Record<string, unknown>;
    /** The schedule in plain terms (see `Schedule`). */
    schedule?: Schedule;
    /** IANA time zone of the schedule; the API defaults to the machine's zone. */
    timezone?: string;
    enabled?: boolean;
  },
  lang?: string,
) => request<ScheduledTask>(`/scheduler/tasks${query({ lang })}`, { method: 'POST', json: data });

/** Partial update: fields left out (or sent as `null`) stay as they are. */
export const updateScheduledTask = (
  id: string,
  data: {
    name?: string;
    prompt?: string;
    schedule?: Schedule;
    timezone?: string;
    trigger_type?: string;
    trigger_args?: Record<string, unknown>;
    enabled?: boolean;
  },
  lang?: string,
) =>
  request<ScheduledTask>(`/scheduler/tasks/${encodeURIComponent(id)}${query({ lang })}`, {
    method: 'PUT',
    json: data,
  });

export async function deleteScheduledTask(id: string): Promise<void> {
  await request(`/scheduler/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/**
 * Run a task once, now, without changing its schedule. The API answers 404 for
 * a task it does not know and 409 while that task is already running.
 */
export const runScheduledTask = (id: string) =>
  request<{ started: boolean }>(`/scheduler/tasks/${encodeURIComponent(id)}/run`, { method: 'POST' });

/** A task's runs, newest first. `lang` chooses the language of `failure_reason`. */
export const getTaskExecutionLogs = (
  taskId: string,
  options: { limit?: number; offset?: number; lang?: string } = {},
) =>
  request<TaskExecutionListResponse>(
    `/scheduler/tasks/${encodeURIComponent(taskId)}/logs${query({
      limit: options.limit,
      offset: options.offset || undefined,
      lang: options.lang,
    })}`,
  );

/* ── External service connections ─────────────────────────── */

export const getConnections = () => request<ConnectionListResponse>('/connections');

/**
 * Ask the backend for a provider's authorization URL.
 *
 * `lang` travels with the OAuth state so the callback page the popup lands on
 * is rendered in the same language as the UI.
 */
export const getAuthorizeUrl = (provider: string, lang = 'en') =>
  request<AuthorizeUrlResponse>(`/connections/${encodeURIComponent(provider)}/authorize${query({ lang })}`, {
    method: 'POST',
  });

/** What a disconnect did: the local tokens are always deleted; the provider may not have confirmed. */
export interface DisconnectResult {
  provider: string;
  disconnected: boolean;
  /** The provider confirmed NOVA's access is gone. */
  revoked: boolean;
  revocation: 'revoked' | 'failed' | 'unsupported' | 'none';
  /** Where the user can remove NOVA's access themselves. */
  manage_url: string;
}

export async function disconnectProvider(provider: string): Promise<DisconnectResult> {
  return request<DisconnectResult>(`/connections/${encodeURIComponent(provider)}`, { method: 'DELETE' });
}

/* ── Pending actions ──────────────────────────────────────── */

export async function listPendingActions(): Promise<PendingAction[]> {
  return (await request<{ actions: PendingAction[] }>('/actions')).actions;
}

const resolveAction = (id: string, verb: 'confirm' | 'cancel') =>
  request<PendingAction>(`/actions/${encodeURIComponent(id)}/${verb}`, { method: 'POST' });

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

/** Delete several documents at once (200 at most); the brain index syncs once. */
export const deleteProjectDocuments = (projectId: string, ids: readonly string[]) =>
  request<{ deleted: string[]; failed: string[] }>(
    `/projects/${encodeURIComponent(projectId)}/documents/delete`,
    { method: 'POST', json: { ids } },
  );

export async function listRemoteFiles(
  provider: 'google' | 'microsoft',
  q: string,
  signal?: AbortSignal,
): Promise<RemoteFile[]> {
  const data = await request<{ files: RemoteFile[] }>(`/connections/${provider}/files${query({ q })}`, { signal });
  return data.files;
}

/* ── Google Drive browser and folder imports ──────────────── */

/** My Drive, Shared with me, Starred, Recent and each shared drive. 409: Google is not connected. */
export async function listDrivePlaces(signal?: AbortSignal): Promise<DrivePlace[]> {
  return (await request<{ places: DrivePlace[] }>('/connections/google/places', { signal })).places;
}

/** One page of a place or a folder in it, folders first; `q` searches by name there. */
export const browseDrive = (
  params: { place: string; folder?: string | null; q?: string; page_token?: string | null; with_path?: boolean },
  signal?: AbortSignal,
) =>
  request<DrivePage>(
    `/connections/google/browse${query({
      place: params.place,
      folder: params.folder || undefined,
      q: params.q?.trim() || undefined,
      page_token: params.page_token || undefined,
      with_path: params.with_path ? true : undefined,
    })}`,
    { signal },
  );

/** Start reading Drive files and folders into a project; answers at once with the import (202). */
export const startDriveImport = (projectId: string, ids: readonly string[], label?: string) =>
  request<DriveImport>(`/projects/${encodeURIComponent(projectId)}/imports`, {
    method: 'POST',
    json: { provider: 'google', ids, ...(label ? { label } : {}) },
  });

export async function listDriveImports(projectId: string, signal?: AbortSignal): Promise<DriveImport[]> {
  return (await request<{ imports: DriveImport[] }>(`/projects/${encodeURIComponent(projectId)}/imports`, { signal })).imports;
}

export const cancelDriveImport = (projectId: string, jobId: string) =>
  request<DriveImport>(
    `/projects/${encodeURIComponent(projectId)}/imports/${encodeURIComponent(jobId)}/cancel`,
    { method: 'POST' },
  );

export async function listLinkedFolders(projectId: string): Promise<LinkedFolder[]> {
  return (await request<{ folders: LinkedFolder[] }>(`/projects/${encodeURIComponent(projectId)}/linked-folders`)).folders;
}

/** Read the linked folders again: new and changed files only. */
export const syncLinkedFolders = (projectId: string, ids?: readonly string[]) =>
  request<DriveImport>(`/projects/${encodeURIComponent(projectId)}/linked-folders/sync`, {
    method: 'POST',
    json: ids ? { ids } : {},
  });

export const unlinkFolder = (projectId: string, folderId: string) =>
  request<{ unlinked: boolean }>(
    `/projects/${encodeURIComponent(projectId)}/linked-folders/${encodeURIComponent(folderId)}`,
    { method: 'DELETE' },
  );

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

/** Check the open items again under the current rules; sets aside the ones that no longer hold. */
export const recheckReviews = () =>
  request<RecheckResult>('/brain/reviews/recheck', { method: 'POST' });

/** Whether a check for things to review is running. An older API answers 404 or 405. */
export const getReviewScan = () => request<{ running: boolean }>('/brain/reviews/scan');

/* ── Inbox ────────────────────────────────────────────────── */

/** Routine results, newest first. `lang` words the reason a run failed. */
export const listInbox = (opts: { limit?: number; offset?: number; lang?: string } = {}) =>
  request<InboxListResponse>(`/inbox${query(opts)}`);

export const getInboxUnreadCount = () => request<{ count: number }>('/inbox/unread-count');

export const markInboxRead = (id: string) =>
  request<{ read: boolean }>(`/inbox/${encodeURIComponent(id)}/read`, { method: 'POST' });

export const markAllInboxRead = () => request<{ updated: number }>('/inbox/read-all', { method: 'POST' });

/** Removes it from the inbox only; the routine's run history keeps it. */
export const deleteInboxItem = (id: string) =>
  request<{ deleted: boolean }>(`/inbox/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** The live event stream's address, for an `EventSource`. */
export const EVENTS_URL = `${API_BASE}/api/v1/events`;

/* ── One-click sign-in ────────────────────────────────────── */

export const startGitHubDeviceFlow = () =>
  request<DeviceFlowStart>('/connections/github/device', { method: 'POST' });

/** Where the sign-in by code stands; `error` says why when it ended for a reason of its own. */
export const getGitHubDeviceStatus = () => request<DeviceFlowStatusResponse>('/connections/github/device/status');

/* ── Automations ──────────────────────────────────────────── */

/**
 * Turn a description into a schedule. Nothing is created: the interface
 * confirms first. `lang` chooses the language of `human` and of a refusal; a
 * refusal (422) may carry a `code` on the `ApiError`.
 */
export const parseAutomation = (text: string, timezone: string, lang?: string) =>
  request<ParsedAutomation>('/scheduler/parse', { method: 'POST', json: { text, timezone, ...(lang ? { lang } : {}) } });

/** Ready-made automations, in the interface's language. */
export async function getAutomationTemplates(lang: string): Promise<AutomationTemplate[]> {
  const data = await request<{ templates: AutomationTemplate[] }>(`/scheduler/templates${query({ lang })}`);
  return data.templates;
}
