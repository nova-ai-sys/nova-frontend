import { describe, expect, it } from 'vitest';
import { TRANSLATIONS, type Lang } from '../translations';
import {
  applyToolEvent,
  currentTool,
  joinList,
  summarizeTools,
  toolIcon,
  toolMeaning,
  toolPhrase,
  type ToolEvent,
} from '../toolActivity';
import type { ToolInfo } from '../types';

/** The app's own `t`, minus React. */
const translator = (lang: Lang) => (key: string, vars?: Record<string, string | number>) => {
  let str = TRANSLATIONS[lang][key] ?? TRANSLATIONS.en[key] ?? key;
  for (const [k, v] of Object.entries(vars ?? {})) str = str.replace(`{${k}}`, String(v));
  return str;
};
const es = translator('es');
const en = translator('en');

/** Every tool the API can call today (agent/graph.py get_tools, nova_mcp/servers, brain/tools.py, agent/chat_tools.py). */
const TABLE: [name: string, esLive: string, esDone: string, enLive: string, enDone: string][] = [
  // NOVA's own tools
  ['web_search', 'Buscando en internet…', 'Ha buscado en internet', 'Searching the web…', 'Searched the web'],
  ['rag_search', 'Buscando en tu cerebro…', 'Ha buscado en tu cerebro', 'Searching your brain…', 'Searched your brain'],
  ['remember', 'Guardando en tu memoria…', 'Ha guardado algo en tu memoria', 'Saving to your memory…', 'Saved something to your memory'],
  ['save_file_to_memory', 'Guardando un archivo en tu memoria…', 'Ha guardado un archivo en tu memoria', 'Saving a file to your memory…', 'Saved a file to your memory'],
  ['find_to_forget', 'Olvidando…', 'Ha buscado qué olvidar', 'Forgetting…', 'Looked for what to forget'],
  ['forget', 'Olvidando…', 'Ha olvidado algo', 'Forgetting…', 'Forgot something'],
  ['get_current_datetime', 'Mirando la hora…', 'Ha mirado la hora', 'Checking the time…', 'Checked the time'],
  ['convert_timezone', 'Convirtiendo entre zonas horarias…', 'Ha convertido entre zonas horarias', 'Converting between time zones…', 'Converted between time zones'],
  ['calculator', 'Calculando…', 'Ha hecho un cálculo', 'Calculating…', 'Did a calculation'],
  ['list_directory', 'Mirando tus archivos…', 'Ha mirado tus archivos', 'Looking at your files…', 'Looked at your files'],
  ['read_csv', 'Leyendo un archivo…', 'Ha leído un archivo', 'Reading a file…', 'Read a file'],
  ['read_excel', 'Leyendo un archivo…', 'Ha leído un archivo', 'Reading a file…', 'Read a file'],
  ['read_text_file', 'Leyendo un archivo…', 'Ha leído un archivo', 'Reading a file…', 'Read a file'],
  ['count_conversation_tokens', 'Midiendo esta conversación…', 'Ha medido esta conversación', 'Measuring this conversation…', 'Measured this conversation'],
  ['execute_python', 'Ejecutando código…', 'Ha ejecutado código', 'Running code…', 'Ran some code'],
  ['connect_service', 'Preparando una conexión…', 'Ha propuesto conectar una cuenta', 'Preparing a connection…', 'Offered to connect an account'],
  ['create_automation', 'Preparando una rutina…', 'Ha propuesto una rutina', 'Preparing a routine…', 'Proposed a routine'],
  ['list_automations', 'Consultando tus rutinas…', 'Ha consultado tus rutinas', 'Checking your routines…', 'Checked your routines'],
  // Google
  ['google_list_emails', 'Mirando tu correo de Gmail…', 'Ha consultado tu correo de Gmail', 'Checking your Gmail inbox…', 'Checked your Gmail inbox'],
  ['google_get_email', 'Leyendo un correo de Gmail…', 'Ha leído un correo de Gmail', 'Reading an email in Gmail…', 'Read an email in Gmail'],
  ['google_send_email', 'Enviando un correo…', 'Ha enviado un correo con Gmail', 'Sending an email…', 'Sent an email with Gmail'],
  ['google_list_calendar_events', 'Consultando tu Google Calendar…', 'Ha consultado tus eventos de Google Calendar', 'Checking your Google Calendar…', 'Checked your events in Google Calendar'],
  ['google_create_calendar_event', 'Creando un evento en Google Calendar…', 'Ha creado un evento en Google Calendar', 'Creating an event in Google Calendar…', 'Created an event in Google Calendar'],
  ['google_update_calendar_event', 'Cambiando un evento de Google Calendar…', 'Ha cambiado un evento de Google Calendar', 'Changing an event in Google Calendar…', 'Changed an event in Google Calendar'],
  ['google_delete_calendar_event', 'Borrando un evento de Google Calendar…', 'Ha borrado un evento de Google Calendar', 'Deleting an event from Google Calendar…', 'Deleted an event from Google Calendar'],
  ['google_list_drive_files', 'Buscando en tu Google Drive…', 'Ha buscado en Google Drive', 'Looking through your Google Drive…', 'Looked through Google Drive'],
  ['google_create_spreadsheet', 'Creando una hoja de cálculo en Google Sheets…', 'Ha creado una hoja de cálculo en Google Sheets', 'Creating a spreadsheet in Google Sheets…', 'Created a spreadsheet in Google Sheets'],
  ['google_append_sheet_rows', 'Añadiendo filas a una hoja de Google Sheets…', 'Ha añadido filas a una hoja de Google Sheets', 'Adding rows to a sheet in Google Sheets…', 'Added rows to a sheet in Google Sheets'],
  ['google_create_document', 'Creando un documento en Google Docs…', 'Ha creado un documento en Google Docs', 'Creating a document in Google Docs…', 'Created a document in Google Docs'],
  // Microsoft
  ['microsoft_list_emails', 'Mirando tu correo de Outlook…', 'Ha consultado tu correo de Outlook', 'Checking your Outlook inbox…', 'Checked your Outlook inbox'],
  ['microsoft_get_email', 'Leyendo un correo de Outlook…', 'Ha leído un correo de Outlook', 'Reading an email in Outlook…', 'Read an email in Outlook'],
  ['microsoft_send_email', 'Enviando un correo…', 'Ha enviado un correo con Outlook', 'Sending an email…', 'Sent an email with Outlook'],
  ['microsoft_list_calendar_events', 'Consultando tu calendario de Outlook…', 'Ha consultado tus eventos de Calendario de Outlook', 'Checking your Outlook Calendar…', 'Checked your events in Outlook Calendar'],
  ['microsoft_create_calendar_event', 'Creando un evento en Calendario de Outlook…', 'Ha creado un evento en Calendario de Outlook', 'Creating an event in Outlook Calendar…', 'Created an event in Outlook Calendar'],
  ['microsoft_update_calendar_event', 'Cambiando un evento de Calendario de Outlook…', 'Ha cambiado un evento de Calendario de Outlook', 'Changing an event in Outlook Calendar…', 'Changed an event in Outlook Calendar'],
  ['microsoft_delete_calendar_event', 'Borrando un evento de Calendario de Outlook…', 'Ha borrado un evento de Calendario de Outlook', 'Deleting an event from Outlook Calendar…', 'Deleted an event from Outlook Calendar'],
  ['microsoft_list_files', 'Buscando en tu OneDrive…', 'Ha buscado en OneDrive', 'Looking through your OneDrive…', 'Looked through OneDrive'],
  // GitHub
  ['github_list_repositories', 'Consultando tus repositorios de GitHub…', 'Ha consultado tus repositorios de GitHub', 'Checking your GitHub repositories…', 'Checked your GitHub repositories'],
  ['github_create_repository', 'Creando un repositorio en GitHub…', 'Ha creado un repositorio en GitHub', 'Creating a repository in GitHub…', 'Created a repository in GitHub'],
  ['github_get_file', 'Leyendo un archivo de GitHub…', 'Ha leído un archivo de GitHub', 'Reading a file in GitHub…', 'Read a file in GitHub'],
  ['github_list_commits', 'Consultando los commits en GitHub…', 'Ha consultado los commits en GitHub', 'Checking commits on GitHub…', 'Checked commits on GitHub'],
  ['github_list_issues', 'Consultando las issues en GitHub…', 'Ha consultado las issues en GitHub', 'Checking issues on GitHub…', 'Checked issues on GitHub'],
  ['github_get_issue', 'Leyendo una issue de GitHub…', 'Ha leído una issue de GitHub', 'Reading an issue on GitHub…', 'Read an issue on GitHub'],
  ['github_create_issue', 'Abriendo una issue en GitHub…', 'Ha abierto una issue en GitHub', 'Opening an issue on GitHub…', 'Opened an issue on GitHub'],
  ['github_comment_issue', 'Comentando una issue en GitHub…', 'Ha comentado una issue en GitHub', 'Commenting on an issue on GitHub…', 'Commented on an issue on GitHub'],
  ['github_list_pull_requests', 'Consultando las pull requests en GitHub…', 'Ha consultado las pull requests en GitHub', 'Checking pull requests on GitHub…', 'Checked pull requests on GitHub'],
  // Tools nobody wrote a phrase for: read from the name, never shown raw.
  ['unknown', 'Usando una herramienta…', 'Ha usado una herramienta', 'Using a tool…', 'Used a tool'],
  ['frobnicate', 'Usando una herramienta…', 'Ha usado una herramienta', 'Using a tool…', 'Used a tool'],
  ['get_weather', 'Consultando información…', 'Ha consultado información', 'Looking something up…', 'Looked something up'],
  ['SearchDocsByLangChain', 'Consultando información…', 'Ha consultado información', 'Looking something up…', 'Looked something up'],
  ['delete_everything', 'Borrando algo…', 'Ha borrado algo', 'Deleting something…', 'Deleted something'],
  ['notion_search_pages', 'Consultando Notion…', 'Ha consultado Notion', 'Checking Notion…', 'Checked Notion'],
  ['mcp__notion__create_page', 'Creando algo en Notion…', 'Ha creado algo en Notion', 'Creating something in Notion…', 'Created something in Notion'],
  ['langchain-docs__search', 'Consultando Langchain Docs…', 'Ha consultado Langchain Docs', 'Checking Langchain Docs…', 'Checked Langchain Docs'],
  ['slack_post_message', 'Enviando con Slack…', 'Ha enviado algo con Slack', 'Sending with Slack…', 'Sent something with Slack'],
  // A connector tool added later still reads well.
  ['google_cancel_calendar_event', 'Borrando un evento de Google Calendar…', 'Ha borrado un evento de Google Calendar', 'Deleting an event from Google Calendar…', 'Deleted an event from Google Calendar'],
  ['google_move_drive_file', 'Cambiando algo en Google Drive…', 'Ha cambiado algo en Google Drive', 'Changing something in Google Drive…', 'Changed something in Google Drive'],
  ['microsoft_reply_email', 'Enviando un correo…', 'Ha enviado un correo con Outlook', 'Sending an email…', 'Sent an email with Outlook'],
  ['github_list_branches', 'Consultando tu GitHub…', 'Ha consultado GitHub', 'Checking your GitHub…', 'Checked GitHub'],
  ['google_search_contacts', 'Consultando tu cuenta de Google…', 'Ha consultado Google', 'Checking your Google account…', 'Checked Google'],
  ['mcp__github__get_issue', 'Leyendo una issue de GitHub…', 'Ha leído una issue de GitHub', 'Reading an issue on GitHub…', 'Read an issue on GitHub'],
];

describe('toolPhrase', () => {
  it.each(TABLE)('%s', (name, esLive, esDone, enLive, enDone) => {
    expect(toolPhrase(es, name, 'live')).toBe(esLive);
    expect(toolPhrase(es, name, 'done')).toBe(esDone);
    expect(toolPhrase(en, name, 'live')).toBe(enLive);
    expect(toolPhrase(en, name, 'done')).toBe(enDone);
  });

  it('never shows a raw identifier or a translation key', () => {
    for (const [name] of TABLE) {
      for (const t of [es, en]) {
        for (const phase of ['live', 'done'] as const) {
          const text = toolPhrase(t, name, phase);
          expect(text, name).not.toMatch(/_|tool\.|\{/);
          // A plain word like "forget" may well be in the phrase; an identifier may not.
          if (/[_\-A-Z]/.test(name)) expect(text, name).not.toContain(name);
        }
      }
    }
  });
});

describe('toolIcon', () => {
  it.each([
    ['google_list_calendar_events', 'google'],
    ['microsoft_send_email', 'microsoft'],
    ['github_list_issues', 'github'],
    ['web_search', 'globe'],
    ['rag_search', 'brain'],
    ['remember', 'brain'],
    ['calculator', 'calculator'],
    ['get_current_datetime', 'clock'],
    ['read_csv', 'folder'],
    ['create_automation', 'routine'],
    ['notion_search_pages', 'plug'],
    ['frobnicate', 'wrench'],
  ])('%s → %s', (name, icon) => {
    expect(toolIcon(toolMeaning(name))).toBe(icon);
  });
});

describe('joinList', () => {
  it.each([
    ['es', [], ''],
    ['es', ['Gmail'], 'Gmail'],
    ['es', ['Gmail', 'la búsqueda web'], 'Gmail y la búsqueda web'],
    ['es', ['A', 'B', 'C'], 'A, B y C'],
    ['en', ['Gmail', 'web search'], 'Gmail and web search'],
    ['en', ['A', 'B', 'C'], 'A, B, and C'],
  ])('%s %j', (lang, items, expected) => {
    expect(joinList(items, lang)).toBe(expected);
  });
});

describe('summarizeTools', () => {
  const tools = [
    { name: 'google_list_calendar_events' },
    { name: 'web_search' },
    { name: 'web_search' },
    { name: 'google_create_calendar_event' },
    { name: 'google_list_emails' },
    { name: 'web_search' },
  ];

  it('groups by service, keeps first-use order and joins in Spanish', () => {
    const summary = summarizeTools(es, 'es', tools);
    expect(summary.line).toBe('Ha usado Google Calendar, la búsqueda web y Gmail');
    expect(summary.icons).toEqual(['google', 'globe']);
    expect(summary.steps).toEqual([
      { text: 'Ha consultado tus eventos de Google Calendar', icon: 'google', count: 1 },
      { text: 'Ha buscado en internet', icon: 'globe', count: 3 },
      { text: 'Ha creado un evento en Google Calendar', icon: 'google', count: 1 },
      { text: 'Ha consultado tu correo de Gmail', icon: 'google', count: 1 },
    ]);
  });

  it('reads the same in English', () => {
    expect(summarizeTools(en, 'en', tools).line).toBe('Used Google Calendar, web search, and Gmail');
    expect(summarizeTools(en, 'en', [{ name: 'rag_search' }, { name: 'remember' }]).line).toBe('Used your brain');
  });

  it('says nothing when no tool ran', () => {
    expect(summarizeTools(es, 'es', [])).toEqual({ line: '', icons: [], steps: [] });
  });
});

describe('applyToolEvent / currentTool', () => {
  const fold = (events: ToolEvent[]): ToolInfo[] => events.reduce(applyToolEvent, [] as ToolInfo[]);

  it('shows the running tool, then nothing once it returns', () => {
    const started = fold([{ type: 'tool_start', name: 'web_search' }]);
    expect(currentTool(started)?.name).toBe('web_search');
    const ended = applyToolEvent(started, { type: 'tool_end', name: 'web_search', result: 'ok' });
    expect(ended).toEqual([{ name: 'web_search', result: 'ok', done: true }]);
    expect(currentTool(ended)).toBeNull();
  });

  it('shows the latest of several running tools', () => {
    const tools = fold([
      { type: 'tool_start', name: 'google_list_calendar_events' },
      { type: 'tool_start', name: 'web_search' },
    ]);
    expect(currentTool(tools)?.name).toBe('web_search');
    expect(currentTool(applyToolEvent(tools, { type: 'tool_end', name: 'web_search', result: '' }))?.name).toBe(
      'google_list_calendar_events',
    );
  });

  it('settles one call at a time when the same tool runs twice', () => {
    const tools = fold([
      { type: 'tool_start', name: 'web_search' },
      { type: 'tool_start', name: 'web_search' },
      { type: 'tool_end', name: 'web_search', result: 'first' },
    ]);
    expect(tools).toEqual([
      { name: 'web_search', result: 'first', done: true },
      { name: 'web_search', result: '' },
    ]);
    expect(currentTool(tools)).toBe(tools[1]);
  });

  it('counts a call that returned empty as finished', () => {
    const tools = fold([
      { type: 'tool_start', name: 'remember' },
      { type: 'tool_end', name: 'remember', result: '' },
    ]);
    expect(currentTool(tools)).toBeNull();
  });

  it('records an end whose start never arrived', () => {
    expect(fold([{ type: 'tool_end', name: 'calculator', result: '4' }])).toEqual([
      { name: 'calculator', result: '4', done: true },
    ]);
  });
});
