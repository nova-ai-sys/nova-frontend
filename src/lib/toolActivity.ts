/**
 * NOVA's tool calls in plain words.
 *
 * The API names tools the way the code does (`google_list_calendar_events`,
 * `rag_search`); the user should read what NOVA is doing instead: "Checking
 * your Google Calendar…" while it runs, "Used Google Calendar and web search"
 * once the reply is done. Nothing here ever returns a raw identifier.
 *
 * NOVA's own tools have their own phrases. Connector tools are understood
 * from their names — provider, verb and object (`google` + `create` +
 * `calendar_event`) — so a tool added to a connector later still reads well.
 * A name nothing can be made of becomes "Using a tool…".
 */

import type { ToolInfo } from './types';

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** Which icon a service shows; the component maps these to real icons. */
export type ToolIcon =
  | 'google'
  | 'microsoft'
  | 'github'
  | 'globe'
  | 'brain'
  | 'folder'
  | 'calculator'
  | 'clock'
  | 'routine'
  | 'plug'
  | 'code'
  | 'hash'
  | 'wrench';

export type ServiceId =
  | 'google-calendar'
  | 'gmail'
  | 'google-drive'
  | 'google-docs'
  | 'google-sheets'
  | 'google'
  | 'outlook'
  | 'microsoft-calendar'
  | 'onedrive'
  | 'microsoft'
  | 'github'
  | 'web'
  | 'brain'
  | 'files'
  | 'calculator'
  | 'clock'
  | 'routines'
  | 'connections'
  | 'code'
  | 'conversation'
  | 'tool';

export type Verb = 'list' | 'read' | 'create' | 'update' | 'delete' | 'send' | 'comment' | 'use';

type ObjectKind = 'event' | 'email' | 'file' | 'document' | 'spreadsheet' | 'rows' | 'repo' | 'commit' | 'issue' | 'pull';

/** What a tool name means, before it is put into words. */
export interface ToolMeaning {
  /** A known service, or `external` for one named only by the tool (an MCP server). */
  service: ServiceId | 'external';
  /** The external service's display name, made from the tool name's prefix. */
  externalName?: string;
  verb: Verb;
  object?: ObjectKind;
  /** The phrase key of one of NOVA's own tools, when it is one. */
  own?: string;
}

const SERVICE_ICON: Record<ServiceId, ToolIcon> = {
  'google-calendar': 'google',
  gmail: 'google',
  'google-drive': 'google',
  'google-docs': 'google',
  'google-sheets': 'google',
  google: 'google',
  outlook: 'microsoft',
  'microsoft-calendar': 'microsoft',
  onedrive: 'microsoft',
  microsoft: 'microsoft',
  github: 'github',
  web: 'globe',
  brain: 'brain',
  files: 'folder',
  calculator: 'calculator',
  clock: 'clock',
  routines: 'routine',
  connections: 'plug',
  code: 'code',
  conversation: 'hash',
  tool: 'wrench',
};

/** NOVA's own tools (tools/, brain/tools.py, agent/chat_tools.py). */
const OWN_TOOLS: Record<string, { service: ServiceId; verb: Verb; phrase?: string }> = {
  web_search: { service: 'web', verb: 'list' },
  rag_search: { service: 'brain', verb: 'list' },
  remember: { service: 'brain', verb: 'create' },
  save_file_to_memory: { service: 'brain', verb: 'create' },
  find_to_forget: { service: 'brain', verb: 'list' },
  forget: { service: 'brain', verb: 'delete' },
  get_current_datetime: { service: 'clock', verb: 'read' },
  convert_timezone: { service: 'clock', verb: 'use' },
  calculator: { service: 'calculator', verb: 'use' },
  list_directory: { service: 'files', verb: 'list' },
  read_csv: { service: 'files', verb: 'read', phrase: 'read_file' },
  read_excel: { service: 'files', verb: 'read', phrase: 'read_file' },
  read_text_file: { service: 'files', verb: 'read', phrase: 'read_file' },
  count_conversation_tokens: { service: 'conversation', verb: 'use' },
  execute_python: { service: 'code', verb: 'use' },
  connect_service: { service: 'connections', verb: 'create' },
  create_automation: { service: 'routines', verb: 'create' },
  list_automations: { service: 'routines', verb: 'list' },
};

const VERBS: Record<string, Verb> = {
  list: 'list',
  search: 'list',
  find: 'list',
  query: 'list',
  lookup: 'list',
  browse: 'list',
  check: 'list',
  get: 'read',
  read: 'read',
  fetch: 'read',
  open: 'read',
  view: 'read',
  show: 'read',
  download: 'read',
  create: 'create',
  add: 'create',
  append: 'create',
  insert: 'create',
  new: 'create',
  make: 'create',
  upload: 'create',
  save: 'create',
  write: 'create',
  update: 'update',
  edit: 'update',
  modify: 'update',
  move: 'update',
  rename: 'update',
  change: 'update',
  patch: 'update',
  set: 'update',
  reschedule: 'update',
  delete: 'delete',
  remove: 'delete',
  cancel: 'delete',
  trash: 'delete',
  archive: 'delete',
  send: 'send',
  reply: 'send',
  forward: 'send',
  post: 'send',
  comment: 'comment',
};

const OBJECTS: Record<string, ObjectKind> = {
  event: 'event',
  events: 'event',
  calendar: 'event',
  meeting: 'event',
  meetings: 'event',
  email: 'email',
  emails: 'email',
  mail: 'email',
  mails: 'email',
  inbox: 'email',
  file: 'file',
  files: 'file',
  drive: 'file',
  folder: 'file',
  folders: 'file',
  document: 'document',
  documents: 'document',
  doc: 'document',
  docs: 'document',
  spreadsheet: 'spreadsheet',
  spreadsheets: 'spreadsheet',
  sheet: 'spreadsheet',
  sheets: 'spreadsheet',
  rows: 'rows',
  row: 'rows',
  repository: 'repo',
  repositories: 'repo',
  repo: 'repo',
  repos: 'repo',
  commit: 'commit',
  commits: 'commit',
  issue: 'issue',
  issues: 'issue',
  pull: 'pull',
  pulls: 'pull',
  pr: 'pull',
  prs: 'pull',
};

/** A provider prefix and the service each kind of object lives in. */
const PROVIDERS: Record<string, { base: ServiceId; by: Partial<Record<ObjectKind, ServiceId>> }> = {
  google: {
    base: 'google',
    by: {
      event: 'google-calendar',
      email: 'gmail',
      file: 'google-drive',
      document: 'google-docs',
      spreadsheet: 'google-sheets',
      rows: 'google-sheets',
    },
  },
  gmail: { base: 'gmail', by: {} },
  microsoft: {
    base: 'microsoft',
    by: { event: 'microsoft-calendar', email: 'outlook', file: 'onedrive', document: 'onedrive', spreadsheet: 'onedrive' },
  },
  outlook: { base: 'outlook', by: { event: 'microsoft-calendar' } },
  onedrive: { base: 'onedrive', by: {} },
  github: { base: 'github', by: {} },
};

/** Prefixes that are never a service's name. */
const NOT_A_SERVICE = new Set(['mcp', 'tool', 'tools', 'nova', 'agent', 'the', 'my', 'all', 'user', 'unknown', 'web']);

/** `google_list_calendar_events`, `mcp__notion__search-pages`, `searchDocs` → words. */
function tokens(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function titleCase(words: string[]): string {
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/** What a tool's name says it does. Pure, and total: any string has a meaning. */
export function toolMeaning(name: string): ToolMeaning {
  const own = OWN_TOOLS[name];
  if (own) return { service: own.service, verb: own.verb, own: own.phrase ?? name };

  // MCP servers' tools may come as `server__tool` (or `mcp__server__tool`):
  // the part before the last double underscore names the server.
  let externalName: string | undefined;
  let rest = name;
  const parts = name.split('__').filter(Boolean);
  if (parts.length > 1) {
    const server = tokens(parts.slice(0, -1).join(' ')).filter((w) => !NOT_A_SERVICE.has(w));
    rest = parts[parts.length - 1];
    const known = server.length === 1 ? PROVIDERS[server[0]] : undefined;
    if (known) rest = `${server[0]}_${rest}`;
    else if (server.length > 0) externalName = titleCase(server);
  }

  const words = tokens(rest);
  const verbAt = words.findIndex((w) => w in VERBS);
  const verb: Verb = verbAt >= 0 ? VERBS[words[verbAt]] : 'use';
  const object = words.map((w) => OBJECTS[w]).filter(Boolean).pop();

  const provider = words.length > 0 ? PROVIDERS[words[0]] : undefined;
  if (provider) {
    return { service: (object && provider.by[object]) || provider.base, verb, object };
  }
  // Reading `name_of_service` + verb, e.g. `notion_search_pages`: the words
  // before the verb name the service.
  if (!externalName && verbAt > 0) {
    const lead = words.slice(0, verbAt).filter((w) => !NOT_A_SERVICE.has(w) && /^[a-z]{3,}$/.test(w));
    if (lead.length > 0 && lead.length === verbAt && !lead.some((w) => w in OBJECTS)) externalName = titleCase(lead);
  }
  if (externalName) return { service: 'external', externalName, verb, object };
  return { service: 'tool', verb, object };
}

/** The service's icon. External services show a plug. */
export function toolIcon(meaning: ToolMeaning): ToolIcon {
  return meaning.service === 'external' ? 'plug' : SERVICE_ICON[meaning.service];
}

/** The service as it reads in a sentence ("Google Calendar", "la búsqueda web"). */
export function serviceName(t: Translate, meaning: ToolMeaning): string {
  return meaning.service === 'external' ? meaning.externalName ?? '' : t(`tool.svc.${meaning.service}`);
}

function serviceYour(t: Translate, meaning: ToolMeaning): string {
  return meaning.service === 'external' ? meaning.externalName ?? '' : t(`tool.svc.${meaning.service}.your`);
}

/** Whether `t` knows a key (an unknown key comes back as itself). */
const has = (t: Translate, key: string) => t(key) !== key;

/**
 * The phrase for one tool call: `live` while it runs ("Consultando tu Google
 * Calendar…"), `done` once it has ("Ha consultado tus eventos de Google
 * Calendar").
 */
export function toolPhrase(t: Translate, name: string, phase: 'live' | 'done'): string {
  const meaning = toolMeaning(name);
  if (meaning.own) return t(`tool.t.${meaning.own}.${phase}`);

  const vars = { name: serviceName(t, meaning), your: serviceYour(t, meaning) };
  if (meaning.service === 'tool') {
    // Nothing names a service: the verb alone ("Looking something up…").
    return t(`tool.do.${meaning.verb === 'read' ? 'list' : meaning.verb}.none.${phase}`);
  }
  const verbs: Verb[] = meaning.verb === 'read' ? ['read', 'list'] : [meaning.verb];
  if (meaning.object) {
    for (const verb of verbs) {
      const key = `tool.do.${verb}.${meaning.object}.${phase}`;
      if (has(t, key)) return t(key, vars);
    }
  }
  const verb = meaning.verb === 'read' ? 'list' : meaning.verb;
  return t(`tool.do.${verb}.${phase}`, vars);
}

/* ── Live state ─────────────────────────────────────────────────────── */

export type ToolEvent = { type: 'tool_start'; name: string } | { type: 'tool_end'; name: string; result: string };

/**
 * The turn's tool calls after one more event. A start adds a running call; an
 * end settles the oldest running call of that name (two parallel searches
 * finish one at a time), or records the call if its start never arrived.
 */
export function applyToolEvent(tools: ToolInfo[], event: ToolEvent): ToolInfo[] {
  if (event.type === 'tool_start') return [...tools, { name: event.name, result: '' }];
  const at = tools.findIndex((tool) => tool.name === event.name && tool.done !== true);
  const settled: ToolInfo = { name: event.name, result: event.result, done: true };
  if (at < 0) return [...tools, settled];
  return tools.map((tool, i) => (i === at ? settled : tool));
}

/** The call to show as the current step: the latest one still running. */
export function currentTool(tools: ToolInfo[]): ToolInfo | null {
  for (let i = tools.length - 1; i >= 0; i--) if (tools[i].done !== true) return tools[i];
  return null;
}

/* ── Summary ────────────────────────────────────────────────────────── */

export interface ToolStep {
  text: string;
  icon: ToolIcon;
  /** How many times the turn took this same step. */
  count: number;
}

export interface ToolSummary {
  /** "Ha usado Google Calendar y la búsqueda web". Empty when no tools ran. */
  line: string;
  /** One icon per kind of service, in the order they were first used. */
  icons: ToolIcon[];
  /** Each distinct step in plain words, first occurrence first. */
  steps: ToolStep[];
}

/** "A, B y C" / "A, B, and C", in the interface's language. */
export function joinList(items: string[], lang: string): string {
  if (items.length <= 1) return items[0] ?? '';
  try {
    return new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' }).format(items);
  } catch {
    return `${items.slice(0, -1).join(', ')} & ${items[items.length - 1]}`;
  }
}

/** What a finished reply did with its tools, grouped by service and de-duplicated. */
export function summarizeTools(t: Translate, lang: string, tools: { name: string }[]): ToolSummary {
  const services: string[] = [];
  const icons: ToolIcon[] = [];
  const steps: ToolStep[] = [];
  for (const tool of tools) {
    const meaning = toolMeaning(tool.name);
    const service = serviceName(t, meaning);
    if (!services.includes(service)) services.push(service);
    const icon = toolIcon(meaning);
    if (!icons.includes(icon)) icons.push(icon);
    const text = toolPhrase(t, tool.name, 'done');
    const seen = steps.find((step) => step.text === text);
    if (seen) seen.count += 1;
    else steps.push({ text, icon, count: 1 });
  }
  return { line: services.length ? t('tool.used', { list: joinList(services, lang) }) : '', icons, steps };
}
