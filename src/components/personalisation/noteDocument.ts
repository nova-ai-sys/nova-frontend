import { ApiError, getNote, isUnavailable, saveNote } from '@/lib/api';

/**
 * One brain note being edited: what is saved, the draft, and what happened to
 * the last save. Kept outside React so the saving rules can be tested without
 * a browser.
 */

export type DocumentPhase = 'loading' | 'ready' | 'unavailable' | 'error';

export interface DocumentState {
  phase: DocumentPhase;
  /** The text as last read from or written to the brain. */
  saved: string;
  draft: string;
  saving: boolean;
  /** The note changed somewhere else since it was opened; the save was refused. */
  conflict: boolean;
  /** The failure of the last load (`phase: 'error'`) or save. */
  error: unknown;
}

export type SaveOutcome = 'saved' | 'conflict' | 'failed' | 'nothing';

export interface DocumentDeps {
  getNote: typeof getNote;
  saveNote: typeof saveNote;
}

/** The API's answer for a note that does not exist, as opposed to a route that does not. */
function isMissingNote(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404 && /note/i.test(err.message);
}

export class NoteDocument {
  readonly path: string;
  private state: DocumentState = { phase: 'loading', saved: '', draft: '', saving: false, conflict: false, error: null };
  /** The version token of the text in `saved`; undefined when the note does not exist yet. */
  private mtime: string | undefined;
  private readonly deps: DocumentDeps;
  private readonly listeners = new Set<() => void>();
  private loadToken = 0;

  constructor(path: string, deps: Partial<DocumentDeps> = {}) {
    this.path = path;
    this.deps = { getNote, saveNote, ...deps };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): DocumentState => this.state;

  get dirty(): boolean {
    return this.state.phase === 'ready' && this.state.draft !== this.state.saved;
  }

  private set(patch: Partial<DocumentState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((notify) => notify());
  }

  /** Read the note. Any draft is replaced by what is in the brain. */
  async load(): Promise<void> {
    const token = ++this.loadToken;
    this.set({ phase: 'loading', error: null, conflict: false });
    try {
      const note = await this.deps.getNote(this.path);
      if (token !== this.loadToken) return;
      this.mtime = note.mtime;
      this.set({ phase: 'ready', saved: note.body, draft: note.body });
    } catch (err) {
      if (token !== this.loadToken) return;
      if (isMissingNote(err)) {
        // Not written yet: start from an empty page, created on the first save.
        this.mtime = undefined;
        this.set({ phase: 'ready', saved: '', draft: '' });
      } else {
        this.set({ phase: isUnavailable(err) ? 'unavailable' : 'error', error: err });
      }
    }
  }

  setDraft(draft: string): void {
    if (this.state.phase !== 'ready' || draft === this.state.draft) return;
    this.set({ draft });
  }

  /** Write the draft. A 409 leaves the draft alone and raises `conflict`. */
  async save(): Promise<SaveOutcome> {
    if (this.state.saving || !this.dirty || this.state.conflict) return 'nothing';
    return this.write(this.mtime);
  }

  /**
   * After a conflict, keep the user's text: read the note's current version
   * token and save over it.
   */
  async overwrite(): Promise<SaveOutcome> {
    if (this.state.saving || this.state.phase !== 'ready') return 'nothing';
    this.set({ saving: true, error: null });
    let mtime: string | undefined;
    try {
      mtime = (await this.deps.getNote(this.path)).mtime;
    } catch (err) {
      if (!isMissingNote(err)) {
        this.set({ saving: false, error: err });
        return 'failed';
      }
    }
    this.set({ saving: false });
    return this.write(mtime);
  }

  private async write(mtime: string | undefined): Promise<SaveOutcome> {
    const body = this.state.draft;
    this.set({ saving: true, error: null });
    try {
      const note = await this.deps.saveNote({ path: this.path, body, ...(mtime ? { mtime } : {}) });
      this.mtime = note.mtime;
      // The API may tidy the text (it removes secrets). Follow it, unless the
      // user typed on while the save was in flight.
      const typedOn = this.state.draft !== body;
      this.set({ saving: false, conflict: false, saved: note.body, draft: typedOn ? this.state.draft : note.body });
      return 'saved';
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        this.set({ saving: false, conflict: true });
        return 'conflict';
      }
      this.set({ saving: false, error: err });
      return 'failed';
    }
  }
}

/** Where a `[[wikilink]]` target opens in the brain. Targets are written without `.md`. */
export function brainHref(target: string): string {
  const path = target.trim().replace(/^\/+/, '');
  return `/brain?note=${encodeURIComponent(/\.md$/i.test(path) ? path : `${path}.md`)}`;
}
