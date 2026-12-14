import { getHistory, sendMessageStream, stopGeneration } from './api';
import type { AgentPlanTask, AgentTaskRuntimeState, OutcomeNote, TokenUsage, ToolInfo } from './types';
import { applyToolEvent } from './toolActivity';

type TaskStateMap = Record<string, AgentTaskRuntimeState>;

/**
 * Per-session generation store.
 *
 * A generation belongs to its *chat*, not to the component that started it.
 * Keeping the in-flight stream in module scope (instead of inside `useChat`)
 * is what lets the user browse other chats while an answer is being written:
 * the stream is never aborted on navigation, and coming back re-attaches to
 * the live state — the pending question stays on screen and the tokens keep
 * arriving where they were.
 */

export interface DisplayMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tools_used: { name: string; result: string }[];
  token_usage: TokenUsage | null;
  timestamp: number;
  elapsed_seconds?: number;
  /** Snapshot of the orchestrator plan that produced this reply, if any. */
  plan?: AgentPlanTask[];
  taskStates?: TaskStateMap;
  /** The outcome of a card, when this message records one. */
  note?: OutcomeNote;
  /** The model that answered, and why routing chose it. */
  model?: string;
  route_reason?: string;
  /** What the model reasoned before this reply, shown folded above it. */
  reasoning?: string;
  reasoning_seconds?: number;
}

export interface ChatRun {
  isLoading: boolean;
  streamingContent: string;
  /** The reasoning streamed so far this turn; never part of `streamingContent`. */
  streamingReasoning: string;
  streamingTools: ToolInfo[];
  statusMessage: string | null;
  error: string | null;
  plan: AgentPlanTask[];
  taskStates: TaskStateMap;
  /**
   * Messages added locally since this run started — the optimistic user
   * bubble plus every answer completed since. The backend only persists a
   * turn once it finishes, so until then these exist nowhere else.
   */
  pending: DisplayMessage[];
  totalTokens: number;
  iterationCount: number;
  /** Epoch ms when the run last went idle; `null` while generating. */
  settledAt: number | null;
}

interface RunInternals {
  controller: AbortController | null;
  streamText: string;
  reasoningText: string;
  lastUserContent: string;
  /** Which user message the last send replaced, when it was an edit. */
  lastEditFrom: number | null;
  queue: string[];
  modelLoadingTimer: ReturnType<typeof setTimeout> | null;
  hasReceivedToken: boolean;
}

/** Snapshot handed to sessions with nothing in flight. Must stay identical. */
const IDLE_RUN: ChatRun = Object.freeze({
  isLoading: false,
  streamingContent: '',
  streamingReasoning: '',
  streamingTools: [],
  statusMessage: null,
  error: null,
  plan: [],
  taskStates: {},
  pending: [],
  totalTokens: 0,
  iterationCount: 0,
  settledAt: 0,
});

const runs = new Map<string, ChatRun>();
const internals = new Map<string, RunInternals>();
const listeners = new Map<string, Set<() => void>>();
const globalListeners = new Set<() => void>();

let idCounter = 0;
const nextId = () => `msg-${++idCounter}-${Date.now()}`;
const RUNS_STORAGE_KEY = 'nova-chat-runs-v1';

// Writing every run to localStorage is a JSON.stringify of every pending
// message in every session; doing it once per streamed token made long
// answers stutter. Coalesce writes, and flush whatever is pending on unload.
const PERSIST_DELAY_MS = 500;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function persistRuns(): void {
  if (persistTimer !== null) return;
  persistTimer = setTimeout(flushRuns, PERSIST_DELAY_MS);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flushRuns());
}

function flushRuns(): void {
  if (persistTimer !== null) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (typeof window === 'undefined' || !('localStorage' in window)) return;

  try {
    const snapshot: Record<string, unknown> = {};
    for (const [sessionId, run] of runs.entries()) {
      const internal = internals.get(sessionId);
      snapshot[sessionId] = {
        ...run,
        lastUserContent: internal?.lastUserContent ?? '',
        queue: internal?.queue ?? [],
      };
    }
    window.localStorage.setItem(RUNS_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    /* ignore storage quota / browser restrictions */
  }
}

/**
 * Validate and clean a persisted pending message before it re-enters the app.
 *
 * `localStorage` round-trips through JSON, so nothing here is type-checked —
 * a message written before a bug fix landed (e.g. `content` as a raw block
 * array instead of a string, from the token-streaming leak this replaces)
 * would otherwise reach `MarkdownRenderer`, which throws on non-string
 * children with no boundary to stop the crash from unmounting the whole app.
 * Also drops the live plan/taskStates: those belong to the previous
 * in-browser run, not the session being reopened.
 */
function sanitizePendingMessage(message: DisplayMessage): DisplayMessage | null {
  if (typeof message.content !== 'string') return null;
  return { ...message, plan: undefined, taskStates: undefined };
}

function sanitizePending(pending: DisplayMessage[]): DisplayMessage[] {
  const cleaned: DisplayMessage[] = [];
  for (const message of pending) {
    const sanitized = sanitizePendingMessage(message);
    if (sanitized) cleaned.push(sanitized);
  }
  return cleaned;
}

function hydrateRuns(): void {
  if (typeof window === 'undefined' || !('localStorage' in window)) return;

  try {
    const raw = window.localStorage.getItem(RUNS_STORAGE_KEY);
    if (!raw) return;

    const snapshot = JSON.parse(raw) as Record<string, Partial<ChatRun> & { lastUserContent?: string; queue?: string[] }>;
    for (const [sessionId, value] of Object.entries(snapshot)) {
      const pending = Array.isArray(value.pending) ? value.pending : [];
      const run: ChatRun = {
        ...IDLE_RUN,
        ...value,
        pending,
        streamingTools: Array.isArray(value.streamingTools) ? value.streamingTools : [],
        plan: Array.isArray(value.plan) ? value.plan : [],
        taskStates: value.taskStates ?? {},
      };

      // After reload, never rehydrate a stale orchestrator plan: it belongs to
      // the previous in-browser live run, not to the session we are reopening.
      // The user may still see the message history, but the workflow diagram is
      // rebuilt only by fresh SSE events from the next live turn.
      run.plan = [];
      run.taskStates = {};
      run.pending = sanitizePending(pending);
      run.streamingContent = '';
      run.streamingReasoning = '';
      run.streamingTools = [];
      run.statusMessage = null;

      runs.set(sessionId, run);
      internals.set(sessionId, {
        controller: null,
        streamText: typeof value.streamingContent === 'string' ? value.streamingContent : '',
        reasoningText: '',
        lastUserContent: typeof value.lastUserContent === 'string' ? value.lastUserContent : '',
        lastEditFrom: null,
        // A queued message from before the reload would otherwise be sent
        // whenever some later run finishes, out of order. Drop it.
        queue: [],
        modelLoadingTimer: null,
        hasReceivedToken: !!value.streamingContent || run.isLoading,
      });
    }
  } catch {
    /* ignore invalid persisted state */
  }
}

/**
 * Re-attach to a generation that was still running server-side when this
 * tab reloaded.
 *
 * The SSE connection itself cannot survive a reload — it belongs to the
 * previous page load's `fetch` call — but `_run_langgraph_task` on the
 * backend is a detached asyncio task that keeps going regardless. Rather
 * than show a stream that will now never receive another event (the old bug
 * this replaces: `isLoading: true` forever, with an empty diagram), poll
 * history until the backend reports the run has settled, then let the
 * normal history-reload path pick up the finished turn.
 */
const RECONNECT_POLL_MS = 2500;
const RECONNECT_MAX_ATTEMPTS = 240; // ~10 minutes, generous for a slow orchestrated run

async function reconnectSession(sessionId: string): Promise<void> {
  for (let attempt = 0; attempt < RECONNECT_MAX_ATTEMPTS; attempt++) {
    if (!getRun(sessionId).isLoading) return; // settled through some other path already

    try {
      const history = await getHistory(sessionId);
      if (!history.is_generating) {
        patch(sessionId, { isLoading: false, settledAt: Date.now(), statusMessage: null });
        return;
      }
      patch(sessionId, { statusMessage: 'Reconnecting to a run in progress…' });
    } catch {
      // Session gone or backend unreachable — stop waiting rather than polling forever.
      patch(sessionId, { isLoading: false, settledAt: Date.now(), statusMessage: null });
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, RECONNECT_POLL_MS));
  }

  // Gave up after the cap — surface it as idle rather than stuck loading forever.
  patch(sessionId, { isLoading: false, settledAt: Date.now(), statusMessage: null });
}

function reconcileAfterReload(): void {
  for (const [sessionId, run] of runs.entries()) {
    if (run.isLoading) void reconnectSession(sessionId);
  }
}

hydrateRuns();
reconcileAfterReload();

/* ── Store plumbing ───────────────────────────────────────── */

let runningSnapshot: string[] = [];

function refreshRunningSnapshot(): void {
  const ids = [...runs.entries()]
    .filter(([, run]) => run.isLoading)
    .map(([id]) => id)
    .sort();
  if (ids.join(' ') !== runningSnapshot.join(' ')) {
    runningSnapshot = ids;
  }
}

function emit(sessionId: string): void {
  refreshRunningSnapshot();
  listeners.get(sessionId)?.forEach((fn) => fn());
  globalListeners.forEach((fn) => fn());
}

function ensure(sessionId: string): ChatRun {
  let run = runs.get(sessionId);
  if (!run) {
    run = { ...IDLE_RUN, pending: [], streamingTools: [], plan: [], taskStates: {}, settledAt: null };
    runs.set(sessionId, run);
  }
  if (!internals.has(sessionId)) {
    internals.set(sessionId, {
      controller: null,
      streamText: '',
      reasoningText: '',
      lastUserContent: '',
      lastEditFrom: null,
      queue: [],
      modelLoadingTimer: null,
      hasReceivedToken: false,
    });
  }
  return run;
}

function patch(sessionId: string, changes: Partial<ChatRun>): void {
  const run = ensure(sessionId);
  runs.set(sessionId, { ...run, ...changes });
  persistRuns();
  emit(sessionId);
}

/**
 * The project a chat is started in, by session.
 *
 * Only the first message needs it — it is what files a new conversation under
 * its project — but it is sent with every message of that session, which saves
 * tracking which send was the first. The API files the chat there each time,
 * so the entry has to go when the chat is moved or the project is deleted.
 */
const sessionProjects = new Map<string, string>();

export function setSessionProject(sessionId: string, projectId: string | null): void {
  if (projectId) sessionProjects.set(sessionId, projectId);
  else sessionProjects.delete(sessionId);
}

/** Stop sending *projectId* with any chat: the project no longer exists. */
export function dropProject(projectId: string): void {
  for (const [sessionId, id] of sessionProjects) {
    if (id === projectId) sessionProjects.delete(sessionId);
  }
}

export function getRun(sessionId: string): ChatRun {
  return runs.get(sessionId) ?? IDLE_RUN;
}

export function subscribe(sessionId: string, cb: () => void): () => void {
  let set = listeners.get(sessionId);
  if (!set) {
    set = new Set();
    listeners.set(sessionId, set);
  }
  set.add(cb);
  return () => {
    set!.delete(cb);
    if (set!.size === 0) listeners.delete(sessionId);
  };
}

export function subscribeAll(cb: () => void): () => void {
  globalListeners.add(cb);
  return () => globalListeners.delete(cb);
}

/** Ids of every session currently generating. Stable while the set doesn't change. */
export function getRunningSessions(): string[] {
  return runningSnapshot;
}

/* ── Running a generation ─────────────────────────────────── */

function clearModelLoadingTimer(internal: RunInternals): void {
  if (internal.modelLoadingTimer) {
    clearTimeout(internal.modelLoadingTimer);
    internal.modelLoadingTimer = null;
  }
}

async function runStream(sessionId: string, content: string, editFrom: number | null = null): Promise<void> {
  ensure(sessionId);
  const internal = internals.get(sessionId)!;

  internal.controller?.abort();
  const controller = new AbortController();
  internal.controller = controller;
  internal.streamText = '';
  internal.reasoningText = '';
  internal.lastUserContent = content;
  internal.lastEditFrom = editFrom;
  internal.hasReceivedToken = false;

  patch(sessionId, {
    isLoading: true,
    settledAt: null,
    error: null,
    streamingContent: '',
    streamingReasoning: '',
    streamingTools: [],
    statusMessage: null,
    plan: [],
    taskStates: {},
  });

  // 5-second timer: if no tokens arrive, show model-loading hint
  internal.modelLoadingTimer = setTimeout(() => {
    if (!internal.hasReceivedToken) patch(sessionId, { statusMessage: 'Loading model...' });
  }, 5000);

  try {
    await sendMessageStream(
      sessionId,
      content,
      {
        onPlan: (tasks) => {
          patch(sessionId, { plan: tasks });
        },
        onTaskStart: (task) => {
          const previous = getRun(sessionId).taskStates[task.id];
          patch(sessionId, {
            taskStates: {
              ...getRun(sessionId).taskStates,
              [task.id]: {
                // A retry re-enters this handler: the tools of the attempt
                // that failed are kept, so the log reads as one continuous
                // account of the task rather than restarting from nothing.
                ...(previous ?? {}),
                state: 'working',
                agent: task.agent,
                skill: task.skill,
                goal: task.goal,
                error: undefined,
              },
            },
          });
        },
        onTaskRetry: (event) => {
          const current = getRun(sessionId).taskStates[event.id];
          patch(sessionId, {
            taskStates: {
              ...getRun(sessionId).taskStates,
              [event.id]: {
                ...(current ?? { state: 'working' }),
                state: 'working',
                attempt: event.attempt,
                attempts_allowed: event.of,
              },
            },
          });
        },
        onReplan: (event) => {
          // Repair tasks join the plan mid-run, so the diagram grows a branch
          // instead of the new work appearing only in the final answer.
          const run = getRun(sessionId);
          const known = new Set(run.plan.map((task) => task.id));
          const added = event.tasks.filter((task) => !known.has(task.id));
          if (added.length === 0) return;
          patch(sessionId, {
            plan: [...run.plan, ...added],
            taskStates: {
              ...run.taskStates,
              ...Object.fromEntries(
                added.map((task) => [
                  task.id,
                  { state: 'pending' as const, skill: task.skill, goal: task.goal, repairs: task.repairs ?? undefined },
                ]),
              ),
            },
          });
        },
        onTaskEnd: (task) => {
          patch(sessionId, {
            taskStates: {
              ...getRun(sessionId).taskStates,
              [task.id]: {
                ...(getRun(sessionId).taskStates[task.id] ?? {}),
                state: task.state,
                agent: task.agent,
                artifact: task.artifact,
                error: task.error,
                elapsed_seconds: task.elapsed_seconds,
                token_usage: task.token_usage,
                budget_note: task.note,
              },
            },
          });
        },
        onToken: (token) => {
          internal.hasReceivedToken = true;
          clearModelLoadingTimer(internal);
          internal.streamText += token;
          patch(sessionId, {
            statusMessage: null,
            streamingContent: internal.streamText,
          });
        },
        onReasoning: (text) => {
          // Reasoning is a sign of life too: the "loading model" hint must go.
          internal.hasReceivedToken = true;
          clearModelLoadingTimer(internal);
          internal.reasoningText += text;
          patch(sessionId, { statusMessage: null, streamingReasoning: internal.reasoningText });
        },
        onReset: (answer, reasoning) => {
          internal.streamText = answer;
          internal.reasoningText = reasoning;
          patch(sessionId, { streamingContent: answer, streamingReasoning: reasoning });
        },
        onToolStart: (name, taskId) => {
          if (taskId) {
            const current = getRun(sessionId).taskStates[taskId];
            if (!current) return;
            patch(sessionId, {
              taskStates: {
                ...getRun(sessionId).taskStates,
                [taskId]: { ...current, tools: [...(current.tools ?? []), { name }] },
              },
            });
            return;
          }
          internal.streamText = '';
          patch(sessionId, {
            streamingTools: applyToolEvent(getRun(sessionId).streamingTools, { type: 'tool_start', name }),
            streamingContent: '',
          });
        },
        onToolEnd: (tool, taskId) => {
          if (taskId) {
            const current = getRun(sessionId).taskStates[taskId];
            if (!current) return;
            const tools = (current.tools ?? []).map((t) =>
              t.name === tool.name && t.result === undefined ? { ...t, result: tool.result } : t,
            );
            patch(sessionId, {
              taskStates: { ...getRun(sessionId).taskStates, [taskId]: { ...current, tools } },
            });
            return;
          }
          patch(sessionId, {
            streamingTools: applyToolEvent(getRun(sessionId).streamingTools, { type: 'tool_end', ...tool }),
          });
        },
        onDone: (data) => {
          // The API's own answer wins: it is the reply with any reasoning
          // taken out, even if the stream showed some of it as text.
          const text = (!data.cancelled && data.response) || internal.streamText || data.response || '';
          const reasoning = data.reasoning || internal.reasoningText;

          // A turn that produced nothing leaves no message behind — appending
          // an empty bubble (or worse, a stale fallback) would look like the
          // agent answered. This covers a cancelled generation *and* a failed
          // one: when the provider rejects the request, the `error` event
          // carries the reason and the blank bubble only hid it, which read as
          // the message never having been sent at all.
          if (!text.trim()) {
            patch(sessionId, {
              streamingContent: '',
              streamingReasoning: '',
              streamingTools: [],
              statusMessage: null,
            });
            return;
          }

          const liveRun = getRun(sessionId);
          const assistantMsg: DisplayMessage = {
            id: nextId(),
            role: 'assistant',
            content: text,
            tools_used: data.tools_used ?? [],
            token_usage: data.token_usage as TokenUsage | null,
            timestamp: Date.now(),
            elapsed_seconds: data.elapsed_seconds,
            model: data.model,
            route_reason: data.route_reason,
            reasoning: reasoning || undefined,
            reasoning_seconds: reasoning ? (data.reasoning_seconds ?? undefined) : undefined,
            // Snapshot the plan onto the message it belongs to — the live
            // `plan`/`taskStates` reset on the next turn, so this is the only
            // place the diagram survives once generation settles.
            plan: liveRun.plan.length > 0 ? liveRun.plan : undefined,
            taskStates: liveRun.plan.length > 0 ? liveRun.taskStates : undefined,
          };

          patch(sessionId, {
            pending: [...getRun(sessionId).pending, assistantMsg],
            totalTokens: data.total_tokens,
            iterationCount: data.iteration_count,
            plan: [],
            taskStates: {},
            streamingContent: '',
            streamingReasoning: '',
            streamingTools: [],
            statusMessage: null,
          });
        },
        onError: (msg) => patch(sessionId, { error: msg, statusMessage: null, plan: [], taskStates: {} }),
        onStatus: (msg) => patch(sessionId, { statusMessage: msg }),
        onCancelled: () => patch(sessionId, { statusMessage: null, plan: [], taskStates: {} }),
      },
      controller.signal,
      { projectId: sessionProjects.get(sessionId) ?? null, editFrom },
    );
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) {
      patch(sessionId, { error: e instanceof Error ? e.message : 'Unknown error' });
    }
  } finally {
    clearModelLoadingTimer(internal);
    // Discarded while streaming (the chat was deleted): patching now would
    // re-create the run and persist the deleted chat back into storage.
    if (internals.get(sessionId) === internal) {
      patch(sessionId, { statusMessage: null });

      const nextMessage = internal.queue.shift();
      if (nextMessage) {
        // Keep isLoading true — immediately process next in queue
        internal.streamText = '';
        void runStream(sessionId, nextMessage);
      } else {
        internal.controller = null;
        patch(sessionId, { isLoading: false, settledAt: Date.now() });
      }
    }
  }
}

/**
 * Send *payload* on behalf of *sessionId*.
 *
 * When *display* is given, that text is shown as the user bubble right away;
 * omit it when the bubble already exists (retry, edited message). *editFrom*
 * is the position, among the user's messages, of the one an edit replaces.
 */
export function send(sessionId: string, payload: string, display?: string, editFrom: number | null = null): void {
  const run = ensure(sessionId);

  if (display !== undefined) {
    patch(sessionId, {
      pending: [
        ...run.pending,
        {
          id: nextId(),
          role: 'user',
          content: display,
          tools_used: [],
          token_usage: null,
          timestamp: Date.now(),
        },
      ],
    });
  }

  if (getRun(sessionId).isLoading) {
    // Queue it — the current stream picks it up when it finishes
    internals.get(sessionId)!.queue.push(payload);
    return;
  }

  void runStream(sessionId, payload, editFrom);
}

/**
 * Stop the current generation.
 *
 * Asks the backend to cancel first and lets the stream finish on its own,
 * so the partial answer arrives through the normal `done` event and the UI
 * ends up showing exactly what was persisted. Aborting locally is only the
 * fallback for when the backend cannot be reached.
 */
export async function stop(sessionId: string): Promise<void> {
  const internal = internals.get(sessionId);
  if (internal) internal.queue = [];
  patch(sessionId, { statusMessage: null });

  const stopped = await stopGeneration(sessionId);
  if (!stopped) {
    internal?.controller?.abort();
    if (internal) internal.controller = null;
    patch(sessionId, {
      isLoading: false,
      settledAt: Date.now(),
      streamingContent: '',
      streamingReasoning: '',
      streamingTools: [],
    });
  }
}

/** Re-send the last message of this session, if any. */
export function retry(sessionId: string): void {
  const internal = internals.get(sessionId);
  if (!internal?.lastUserContent || getRun(sessionId).isLoading) return;
  patch(sessionId, { error: null });
  void runStream(sessionId, internal.lastUserContent, internal.lastEditFrom);
}

/** Drop every pending message, keeping any in-flight stream untouched. */
export function resetPending(sessionId: string): void {
  if (runs.has(sessionId)) patch(sessionId, { pending: [] });
}

/**
 * Keep only the first *count* pending messages, optionally rewriting the last
 * one that survives — used when a user edits a message mid-conversation.
 */
export function truncatePending(sessionId: string, count: number, lastContent?: string): void {
  const run = runs.get(sessionId);
  if (!run) return;
  const kept = run.pending.slice(0, count);
  if (lastContent !== undefined && kept.length > 0) {
    kept[kept.length - 1] = { ...kept[kept.length - 1], content: lastContent };
  }
  patch(sessionId, { pending: kept });
}

/**
 * Forget a settled run once the backend history has absorbed it.
 *
 * *since* is the moment the history request was issued: a run that settled
 * after that point is not in the response yet, so its messages must stay.
 *
 * A run that ended in an error is kept: the error and its retry exist only
 * here, and dropping them made a failed message vanish without a word. Only
 * the pending messages that *persisted* (the history just loaded) already
 * ends with are dropped, so nothing is shown twice.
 */
export function releaseIfSettledBefore(
  sessionId: string,
  since: number,
  persisted: readonly Pick<DisplayMessage, 'role' | 'content'>[] = [],
): void {
  const run = runs.get(sessionId);
  if (!run || run.isLoading) return;
  if (run.settledAt === null || run.settledAt > since) return;
  if (!run.error) {
    discard(sessionId);
    return;
  }

  const same = (a: Pick<DisplayMessage, 'role' | 'content'>, b: typeof a) =>
    a.role === b.role && a.content === b.content;
  let absorbed = Math.min(run.pending.length, persisted.length);
  for (; absorbed > 0; absorbed--) {
    const tail = persisted.slice(persisted.length - absorbed);
    if (tail.every((m, i) => same(m, run.pending[i]))) break;
  }
  if (absorbed > 0) patch(sessionId, { pending: run.pending.slice(absorbed) });
}

/** Drop all state for a session (its stream too, if any). */
export function discard(sessionId: string): void {
  const internal = internals.get(sessionId);
  if (internal) {
    clearModelLoadingTimer(internal);
    internal.controller?.abort();
    internal.queue = [];
  }
  internals.delete(sessionId);
  runs.delete(sessionId);
  persistRuns();
  emit(sessionId);
}
