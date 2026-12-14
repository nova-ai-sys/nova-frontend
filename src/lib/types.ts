export interface ToolInfo {
  name: string;
  result: string;
  /** Set once the call has returned, while the reply is still streaming. */
  done?: boolean;
}

export interface TokenUsage {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
  [key: string]: unknown;
}

/**
 * Lifecycle of one plan task. Mirrors `nova_a2a.models.TaskState`, minus the
 * states that never reach the UI — `canceled` does, whenever a run is stopped
 * mid-plan, and omitting it left the diagram rendering an undefined style.
 */
export type AgentTaskState =
  | 'pending'
  | 'working'
  | 'completed'
  | 'failed'
  | 'canceled'
  | 'skipped';

/** A plan task merged with its execution outcome, as persisted with a message. */
export interface AgentTaskStateSnapshot {
  id: string;
  skill: string;
  goal: string;
  depends_on: string[];
  agent?: string | null;
  state: AgentTaskState;
  artifact?: string | null;
  error?: string | null;
  elapsed_seconds?: number | null;
  /** Tools this agent called — what the activity log replays after a reload. */
  tools?: ToolInfo[];
  /** This agent's share of the turn's token cost. */
  token_usage?: TokenUsage | null;
  /** Why an execution budget cut this agent short, when one did. */
  budget_note?: string | null;
}

/**
 * Live runtime state of one plan task, as the diagram renders it.
 *
 * The single definition on purpose: this shape is written by the SSE handlers,
 * stored per run, snapshotted onto a message and rehydrated from history, and
 * a field added to only three of those four places is a silent data loss.
 */
export interface AgentTaskRuntimeState {
  state: AgentTaskState;
  agent?: string;
  skill?: string;
  goal?: string;
  artifact?: string;
  error?: string;
  elapsed_seconds?: number;
  /** Tools this task's agent has called so far, in order. */
  tools?: { name: string; result?: string }[];
  /** This agent's share of the turn's token cost. */
  token_usage?: TokenUsage;
  /** Set when an execution budget stopped this agent early. */
  budget_note?: string;
  /** Attempt currently running, when this task had to be retried. */
  attempt?: number;
  /** Attempts the retry policy allows in total. */
  attempts_allowed?: number;
  /** Id of the failed task this one was planned to replace. */
  repairs?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  tools_used: ToolInfo[];
  token_usage: TokenUsage | null;
  /** Wall-clock seconds the assistant took to produce this message. */
  elapsed_seconds?: number | null;
  /** The orchestrator plan that produced this reply, if it was orchestrated. */
  plan?: AgentTaskStateSnapshot[];
  /** Identifier of the orchestrated turn that produced this reply. */
  run_id?: string | null;
  /** Set when NOVA itself recorded the outcome of a card; `content` is then worded for the model. */
  note?: OutcomeNote | null;
  /** The model that wrote this reply, and why routing chose it (a code such as `keyword:compara`). */
  model?: string | null;
  route_reason?: string | null;
  /** What the model reasoned before answering: never part of `content`. */
  reasoning?: string | null;
  /** How long it reasoned, in seconds, when that was timed. */
  reasoning_seconds?: number | null;
}

/** What became of a card the user answered in a chat. */
export interface OutcomeNote {
  kind: string;
  status: string;
  name?: string;
}

export interface HistoryResponse {
  session_id: string;
  messages: ChatMessage[];
  total_tokens: number;
  iteration_count: number;
  /** Whether a background generation is still running server-side for this session. */
  is_generating?: boolean;
}

export interface SessionSummary {
  session_id: string;
  title: string;
  message_count: number;
  created_at: number; // epoch seconds
  updated_at: number; // epoch seconds
  /** The project this chat belongs to, when it belongs to one. */
  project_id?: string | null;
}


/* ── Settings ─────────────────────────────────────────────── */

export type LLMProvider = 'ollama' | 'openai' | 'anthropic' | 'gemini';

export interface SettingsData {
  provider: LLMProvider;
  model_name: string;
  temperature: number;
  ollama_base_url: string;
  model_tiers: Record<string, string[]>;
  openai_key_set: boolean;
  anthropic_key_set: boolean;
  openai_key_masked: string;
  anthropic_key_masked: string;
  gemini_key_set: boolean;
  gemini_key_masked: string;
  /** Automatic model routing (Ollama only): simple turns to `light_model`, the rest to `heavy_model`. */
  routing_enabled?: boolean;
  /** Empty when no light model is chosen and qwen3:4b is not installed. */
  light_model?: string;
  heavy_model?: string;
}

/* ── Ollama models ────────────────────────────────────────── */

export interface OllamaModel {
  name: string;
  size: number;
  modified_at: string;
  tier: string;
}

export interface OllamaStatus {
  running: boolean;
  base_url: string;
}

export interface OllamaCatalogModel {
  name: string;
  tier: string;
  provider: string;
  size_gb: number;
  downloaded: boolean;
  /** Runs comfortably on this machine; null when NOVA cannot tell. */
  fits?: boolean | null;
  /** The one NOVA suggests for this machine. */
  recommended?: boolean;
}

export interface ProviderModel {
  id: string;
  display_name: string;
}

export interface ProviderTestResult {
  valid: boolean;
  models: ProviderModel[];
  error: string | null;
}

export interface PullProgress {
  type: 'progress' | 'done' | 'error';
  status?: string;
  total?: number;
  completed?: number;
  message?: string;
}

/* ── Stream events ────────────────────────────────────────── */

export interface AgentPlanTask {
  id: string;
  skill: string;
  goal: string;
  depends_on: string[];
  agent?: string | null;
}

export interface StreamPlanEvent {
  type: 'plan';
  tasks: AgentPlanTask[];
}

export interface StreamTokenEvent {
  type: 'token';
  content: string;
}

/** A piece of the model's reasoning: shown folded away, never in the answer. */
export interface StreamReasoningEvent {
  type: 'reasoning';
  content: string;
}

/**
 * The stream found that text it had sent was on the wrong side (an answer
 * that turned out to be reasoning, or the reverse): both are replaced.
 */
export interface StreamResetEvent {
  type: 'reset';
  content: string;
  reasoning: string;
}

export interface StreamTaskStartEvent {
  type: 'task_start';
  id: string;
  agent: string;
  skill: string;
  goal: string;
}

export interface StreamTaskEndEvent {
  type: 'task_end';
  id: string;
  agent: string;
  state: 'completed' | 'failed' | 'canceled' | 'skipped';
  artifact?: string;
  error?: string;
  elapsed_seconds?: number;
  token_usage?: TokenUsage;
  /** Why an execution budget stopped this agent, when one did. */
  note?: string;
}

/** A transient failure being attempted again, before the retry runs. */
export interface StreamTaskRetryEvent {
  type: 'task_retry';
  id: string;
  agent: string;
  attempt: number;
  of: number;
  error?: string;
}

/** The planner replaced failed tasks with a different approach. */
export interface StreamReplanEvent {
  type: 'replan';
  round: number;
  tasks: (AgentPlanTask & { repairs?: string | null })[];
}

export interface StreamToolStartEvent {
  type: 'tool_start';
  name: string;
  task_id?: string;
}

export interface StreamToolEndEvent {
  type: 'tool_end';
  name: string;
  result: string;
  task_id?: string;
}

export interface StreamDoneEvent {
  type: 'done';
  response: string;
  tools_used: ToolInfo[];
  token_usage: TokenUsage | null;
  total_tokens: number;
  iteration_count: number;
  elapsed_seconds: number;
  /** True when the user stopped the generation before it finished. */
  cancelled?: boolean;
  model?: string;
  route_reason?: string;
  reasoning?: string;
  reasoning_seconds?: number | null;
}

/** Emitted just before `done` when the user pressed stop. */
export interface StreamCancelledEvent {
  type: 'cancelled';
}

export interface StreamErrorEvent {
  type: 'error';
  message: string;
}

export interface StreamStatusEvent {
  type: 'status';
  message: string;
}

export type StreamEvent =
  | StreamPlanEvent
  | StreamTokenEvent
  | StreamReasoningEvent
  | StreamResetEvent
  | StreamTaskStartEvent
  | StreamTaskEndEvent
  | StreamTaskRetryEvent
  | StreamReplanEvent
  | StreamToolStartEvent
  | StreamToolEndEvent
  | StreamDoneEvent
  | StreamCancelledEvent
  | StreamErrorEvent
  | StreamStatusEvent;

/* ── Scheduler ───────────────────────────────────────────── */

export interface ScheduledTask {
  id: string;
  name: string;
  prompt: string;
  trigger_type: 'cron' | 'interval';
  trigger_args: Record<string, unknown>;
  enabled: boolean;
  created_at: string | null;
  updated_at: string | null;
  last_run_at: string | null;
  next_run_at: string | null;
  /** The schedule in plain terms — what the interface edits instead of cron. */
  schedule?: Schedule | null;
  /** When it runs next (ISO). Newer name for `next_run_at`. */
  next_run?: string | null;
  /** The schedule as a sentence, e.g. "Every Friday at 09:00". */
  human?: string | null;
  /** IANA time zone the schedule is read in. Absent on an older API. */
  timezone?: string | null;
}

export type ScheduleKind = 'once' | 'daily' | 'weekly' | 'monthly' | 'interval';

/** A schedule without cron. Which fields matter depends on `kind`. */
export interface Schedule {
  kind: ScheduleKind;
  /** "HH:MM", 24-hour — daily, weekly and monthly. */
  time?: string;
  /** Weekdays, 0 = Monday — weekly. */
  days?: number[];
  /** 1–31 — monthly. */
  day_of_month?: number;
  /** interval. */
  every_minutes?: number;
  /** ISO date-time — once. */
  at?: string;
}

/** A ready-made automation the user can start from. */
export interface AutomationTemplate {
  id: string;
  name: string;
  prompt: string;
  schedule: Schedule;
  human: string;
  /** The connection it needs to be useful (`"google"`, `"microsoft"`), or `null`. */
  requires: string | null;
}

/** What NOVA understood from a description of an automation. Nothing is created yet. */
export interface ParsedAutomation {
  name: string;
  prompt: string;
  schedule: Schedule;
  human: string;
}

export interface ScheduledTaskListResponse {
  tasks: ScheduledTask[];
  count: number;
}

export interface TaskExecution {
  id: string;
  task_id: string;
  started_at: string;
  finished_at: string | null;
  duration_seconds: number | null;
  status: string;
  /** `true`/`false` once the run has ended, `null` while it is running. Absent on an older API. */
  succeeded?: boolean | null;
  /** The answer, shortened for a list; `result_summary` has the long form. */
  result?: string | null;
  /** Why it failed, in plain words; `error` keeps the raw text. */
  failure_reason?: string | null;
  result_summary: string | null;
  error: string | null;
  tokens_used: number | null;
}

export interface TaskExecutionListResponse {
  executions: TaskExecution[];
  count: number;
}

/* ── Inbox: where routine results arrive ──────────────────── */

/** One finished routine run. `id` is the run's id. */
export interface InboxItem {
  id: string;
  task_id: string;
  task_name: string;
  status: 'success' | 'error';
  started_at: string;
  finished_at: string | null;
  /** The whole answer (Markdown), or a short readable reason when it failed. */
  text: string;
  read: boolean;
}

export interface InboxListResponse {
  items: InboxItem[];
  total: number;
  unread: number;
}

/** What `GET /api/v1/events` sends. */
export type LiveEvent =
  | { type: 'ping' }
  | { type: 'inbox'; id: string; task_id?: string; task_name: string; status: 'success' | 'error'; preview: string }
  | { type: 'import'; job: DriveImport };

/* ── External service connections ────────────────────────── */

export type ConnectionProvider = 'google' | 'microsoft' | 'github';

export interface ConnectionStatus {
  provider: ConnectionProvider;
  label: string;
  description: string;
  /** The server has OAuth app credentials for this provider. */
  configured: boolean;
  /**
   * Where those credentials came from: an app the user registered (`database`,
   * or `environment` for the .env file) or the one NOVA ships with (`builtin`).
   */
  credentials_source: 'database' | 'environment' | 'builtin' | null;
  /** The user has an active connection. */
  connected: boolean;
  account_email: string | null;
  account_name: string | null;
  /** Scopes granted by the connected account. */
  scopes: string[];
  /** Scopes NOVA asks for when connecting. */
  required_scopes: string[];
  expires_at: number | null;
  /** Redirect URI to register in the provider's developer console. */
  redirect_uri: string;
  /** Developer console where the app is registered. */
  console_url: string;
  /** NOVA can register the app automatically (GitHub only). */
  supports_auto_setup: boolean;
  /**
   * How one-click sign-in works for this provider: a popup (`pkce`), a code
   * typed at the provider (`device`), or not at all until the user registers
   * their own application (`setup_required`). Absent on an older API.
   */
  sign_in?: SignInMethod;
}

export type SignInMethod = 'pkce' | 'device' | 'setup_required';

/** A GitHub device-flow sign-in in progress. */
export interface DeviceFlowStart {
  user_code: string;
  verification_uri: string;
  /** Seconds until the code stops working. */
  expires_in: number;
  /** Seconds to wait between status checks. */
  interval: number;
}

export type DeviceFlowStatus = 'pending' | 'connected' | 'expired' | 'denied';

export interface DeviceFlowStatusResponse {
  status: DeviceFlowStatus;
  /**
   * A short reason when the sign-in ended for a cause other than the user
   * declining or the code running out (for example an error at the service).
   */
  error?: string | null;
}

/** A file in a connected drive, offered for adding to a project. */
export interface RemoteFile {
  id: string;
  name: string;
  mime: string;
  modified: string | null;
  url: string | null;
}

export interface ConnectionListResponse {
  connections: ConnectionStatus[];
  /** Whether the caller may register OAuth applications (operator action). */
}

export interface AuthorizeUrlResponse {
  provider: string;
  authorize_url: string;
  state: string;
}

/* ── Host resource metrics ────────────────────────────────── */

export interface CpuMetrics {
  percent: number;
  per_core: number[];
  cores_logical: number | null;
  cores_physical: number | null;
  frequency_mhz: number | null;
  /** Only Linux-like hosts expose this; Windows reports nothing readable. */
  temperature_celsius: number | null;
}

export interface MemoryMetrics {
  total_bytes: number;
  used_bytes: number;
  available_bytes: number;
  percent: number;
}

export interface SwapMetrics {
  total_bytes: number;
  used_bytes: number;
  percent: number;
}

/** Counters are optional: a driver reports `[N/A]` for what a card lacks. */
export interface GpuMetrics {
  index: number;
  name: string;
  utilization_percent: number | null;
  memory_used_bytes: number | null;
  memory_total_bytes: number | null;
  memory_percent: number | null;
  temperature_celsius: number | null;
  power_watts: number | null;
}

export interface ProcessMetrics {
  pid: number;
  memory_bytes: number;
  /** Already divided by the core count, so it shares the 0–100 axis. */
  cpu_percent: number;
  threads: number;
}

export interface DiskMetrics {
  device: string;
  mountpoint: string;
  fstype: string;
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  percent: number;
  /** The volume holding the local model weights — the one that stops NOVA. */
  holds_models: boolean;
}

export interface DiskIoMetrics {
  read_bytes_per_sec: number;
  write_bytes_per_sec: number;
}

export interface NetworkMetrics {
  sent_bytes_per_sec: number;
  received_bytes_per_sec: number;
}

/** One sample of the API host's resources. */
export interface SystemMetrics {
  /** Epoch seconds — the x value this sample is plotted at. */
  timestamp: number;
  available: boolean;
  error: string | null;
  platform: string;
  hostname: string;
  uptime_seconds: number | null;
  cpu: CpuMetrics | null;
  memory: MemoryMetrics | null;
  swap: SwapMetrics | null;
  gpus: GpuMetrics[];
  gpu_backend: string | null;
  disks: DiskMetrics[];
  /** Null until a second poll gives the rates something to diff against. */
  disk_io: DiskIoMetrics | null;
  network: NetworkMetrics | null;
  models_path: string | null;
  process: ProcessMetrics | null;
}

/* ── Pending actions (confirm before NOVA acts on a service) ── */

export type PendingActionStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'failed'
  | 'cancelled'
  | 'expired';

export interface PendingAction {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  session_id: string | null;
  origin: 'chat' | 'automation' | 'a2a' | string;
  status: PendingActionStatus;
  created_at: string;
  resolved_at: string | null;
  result: string | null;
}

/* ── Projects ─────────────────────────────────────────────── */

export interface Project {
  id: string;
  name: string;
  slug: string;
  /** A palette key from `lib/projects` or any CSS colour; null for the default. */
  color: string | null;
  /** Instructions NOVA follows in every chat of this project. */
  instructions: string;
  created_at: string;
  chat_count: number;
  document_count: number;
}

export type ProjectDocumentKind = 'upload' | 'drive' | 'onedrive';
export type ProjectDocumentStatus = 'ready' | 'missing' | 'error';

export interface ProjectDocument {
  id: string;
  project_id: string;
  name: string;
  kind: ProjectDocumentKind;
  mime: string;
  size: number;
  chunks: number;
  /** The brain note holding this document's text. */
  note_path: string;
  source_url: string | null;
  /** The Drive folders it came from, for a folder import ("Marketing › 2026"). */
  source_path?: string | null;
  status: ProjectDocumentStatus;
  added_at: string;
}

/* ── Google Drive browser and folder imports ──────────────── */

export type DrivePlaceKind = 'my_drive' | 'shared_with_me' | 'starred' | 'recent' | 'shared_drive';

/** Where files live: My Drive, Shared with me, Starred, Recent, or a shared drive (`drive:<id>`). */
export interface DrivePlace {
  id: string;
  kind: DrivePlaceKind;
  /** A shared drive's name; the fixed places are named by the interface. */
  name: string | null;
}

/** A file or folder in Drive, as `GET /connections/google/browse` lists it. */
export interface DriveItem {
  id: string;
  name: string;
  mime: string;
  folder: boolean;
  /** NOVA can read it (or it is a folder). */
  supported: boolean;
  modified: string | null;
  size: number | null;
  owner: string | null;
  icon_link: string | null;
  url: string | null;
  drive_id: string | null;
  shortcut: boolean;
}

export interface DriveCrumb {
  id: string;
  name: string;
}

export interface DrivePage {
  items: DriveItem[];
  next_page_token: string | null;
  incomplete: boolean;
  /** The folders from the place down to the one asked for, when asked with `with_path`. */
  path: DriveCrumb[] | null;
}

export type DriveImportStatus = 'listing' | 'importing' | 'saving' | 'done' | 'cancelled' | 'failed';

/** Why a file was not read: what it is (video, image…) or what stopped it. */
export type DriveSkipReason =
  | 'video'
  | 'image'
  | 'audio'
  | 'archive'
  | 'other'
  | 'unchanged'
  | 'too_large'
  | 'no_text'
  | 'limit';

/** An import of Drive files and folders into a project, running or finished. */
export interface DriveImport {
  id: string;
  project_id: string;
  provider: 'google';
  label: string;
  status: DriveImportStatus;
  found: number;
  total: number;
  done: number;
  imported: number;
  updated: number;
  skipped: Partial<Record<DriveSkipReason, number>>;
  skipped_total: number;
  failed: number;
  failures: { name: string; reason: string }[];
  current: string | null;
  capped: boolean;
  too_deep: number;
  limits: { max_depth: number; max_files: number };
  folders: { id: string; name: string }[];
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

/** A Drive folder imported into a project, which "Sync again" reads anew. */
export interface LinkedFolder {
  id: string;
  provider: 'google';
  name: string;
  drive_id: string | null;
  linked_at: string;
  last_synced_at: string | null;
}

/* ── Brain ────────────────────────────────────────────────── */

export type NoteType =
  | 'profile'
  | 'instructions'
  | 'memory'
  | 'conversation'
  | 'project'
  | 'document'
  | 'context'
  | 'resolution'
  | 'note';

export interface NoteSummary {
  /** Vault-relative, forward slashes, ends in `.md`. */
  path: string;
  title: string;
  type: NoteType;
  project: string | null;
  updated: string | null;
}

export interface Note {
  path: string;
  title: string;
  type: NoteType;
  project: string | null;
  meta: Record<string, unknown>;
  body: string;
  /** Opaque version token: send it back on save to detect a change on disk. */
  mtime: string;
}

export interface BrainGraphNode {
  /** The note's path. */
  id: string;
  title: string;
  type: NoteType;
  project: string | null;
}

export interface BrainGraph {
  nodes: BrainGraphNode[];
  edges: { source: string; target: string }[];
}

export interface BrainSearchResult {
  path: string;
  title: string;
  snippet: string;
  score: number;
}

export interface BrainStatus {
  /** Where the vault lives on disk. */
  path: string;
  notes: number;
  available: boolean;
}

/* ── Review panel ─────────────────────────────────────────── */

export type ReviewStatus = 'open' | 'resolved' | 'dismissed';

export interface ReviewSource {
  path: string;
  title: string;
  excerpt: string;
}

/** An inconsistency an agent found between notes, waiting for the user's word. */
export interface Review {
  id: string;
  status: ReviewStatus;
  summary: string;
  sources: ReviewSource[];
  comment: string | null;
  created_at: string;
  resolved_at: string | null;
  /** Who closed it: the user, or NOVA (a newer fact settled it, or a re-check set it aside). */
  resolved_by?: 'user' | 'nova' | null;
}

/** What checking the open items again did with them. */
export interface RecheckResult {
  checked: number;
  kept: number;
  dismissed: number;
  resolved: number;
}
