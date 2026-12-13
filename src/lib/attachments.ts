/**
 * Files attached to a chat message.
 *
 * NOVA reads a file as text and sends that text inside the message, so the
 * model sees it and so does the history. This module is the one place that
 * knows the wire format, in both directions: `composeMessage` writes it and
 * `parseMessage` reads it back, which is what lets a message loaded from
 * history show its attachments as cards and not as a wall of pasted text.
 */

export interface Attachment {
  name: string;
  /** The text NOVA read from the file. */
  content: string;
  /** Size of the original file in bytes; unknown for messages from history. */
  size?: number;
}

export interface ParsedMessage {
  text: string;
  attachments: Attachment[];
}

const FILES_MARK = '[Attached files]\n';
const MESSAGE_MARK = '[Message]\n';
const FILE_HEADER = /^--- (.+) ---$/;

export function composeMessage(text: string, attachments?: Attachment[]): string {
  if (!attachments || attachments.length === 0) return text;
  const parts = attachments.map((f) => `--- ${f.name} ---\n${f.content}`).join('\n\n');
  const prefix = `${FILES_MARK}${parts}\n\n`;
  return text ? `${prefix}${MESSAGE_MARK}${text}` : prefix;
}

export function parseMessage(content: string): ParsedMessage {
  if (!content.startsWith(FILES_MARK)) return { text: content, attachments: [] };

  let body = content.slice(FILES_MARK.length);
  let text = '';
  // The user's own words come last; take the last marker, since a file may
  // itself contain the marker text.
  const at = body.lastIndexOf(`\n\n${MESSAGE_MARK}`);
  if (at >= 0) {
    text = body.slice(at + 2 + MESSAGE_MARK.length);
    body = body.slice(0, at);
  }

  const attachments: Attachment[] = [];
  let current: { name: string; lines: string[] } | null = null;
  const lines = body.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const header = FILE_HEADER.exec(lines[i]);
    // A header starts a file only at the very top or after a blank line,
    // which is how composeMessage separates files. A "--- x ---" line in the
    // middle of a file's text stays part of that file.
    if (header && (current === null || lines[i - 1] === '')) {
      if (current) attachments.push(finish(current));
      current = { name: header[1], lines: [] };
    } else if (current) {
      current.lines.push(lines[i]);
    }
  }
  if (current) attachments.push(finish(current));
  if (attachments.length === 0) return { text: content, attachments: [] };
  return { text, attachments };
}

/** What to name a chat after: the words typed, or else the files' names. */
export function titleSource(content: string): string {
  const { text, attachments } = parseMessage(content);
  return text.trim() || attachments.map((f) => f.name).join(', ') || content;
}

function finish(file: { name: string; lines: string[] }): Attachment {
  return { name: file.name, content: file.lines.join('\n').replace(/\n+$/, '') };
}

export type AttachmentKind = 'pdf' | 'sheet' | 'code' | 'data' | 'web' | 'text';

const KINDS: Record<AttachmentKind, string[]> = {
  pdf: ['pdf'],
  sheet: ['csv', 'tsv'],
  data: ['json', 'jsonl', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'env', 'sql', 'log'],
  web: ['html', 'htm', 'css', 'scss', 'sass', 'less', 'svg', 'vue', 'svelte'],
  code: [
    'py', 'js', 'ts', 'tsx', 'jsx', 'java', 'c', 'cpp', 'h', 'hpp', 'cs', 'go', 'rs', 'rb', 'php',
    'swift', 'kt', 'scala', 'lua', 'r', 'jl', 'pl', 'pm', 'ex', 'exs', 'erl', 'hs', 'clj', 'sh',
    'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd', 'prisma', 'graphql', 'gql',
  ],
  text: [],
};

/** "report.final.PDF" → "pdf"; a name without a dot has no extension. */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function kindOf(name: string): AttachmentKind {
  const ext = extensionOf(name);
  for (const kind of Object.keys(KINDS) as AttachmentKind[]) {
    if (KINDS[kind].includes(ext)) return kind;
  }
  return 'text';
}

/** The badge on the card: the format in capitals, or "FILE" when unknown. */
export function formatLabel(name: string): string {
  const ext = extensionOf(name);
  return ext && ext.length <= 5 ? ext.toUpperCase() : 'FILE';
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
