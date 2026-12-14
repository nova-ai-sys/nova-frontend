import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as api from '@/lib/api';
import * as chatRuns from '@/lib/chatRuns';
import {
  localProject,
  migrateFolders,
  readLegacyFolders,
  writeLegacyFolders,
  type LegacyFolder,
  type MigrationResult,
  type WorkspaceProject,
} from '@/lib/projects';
import type { Project } from '@/lib/types';

/**
 * The workspace: the list of chats and the projects they are filed under.
 *
 * It lives above the routes, so the sidebar shows the same chats and projects
 * whichever section is open. The API is the source of truth for both; the
 * browser only remembers AI-generated titles, and stands in for projects while
 * the API cannot be reached.
 */

export interface ChatEntry {
  id: string;
  title: string;
  messageCount: number;
  createdAt: number;
  projectId?: string;
}

/** A history entry as stored; `folderId` is what older versions wrote. */
type StoredChat = ChatEntry & { folderId?: string };

const HISTORY_KEY = 'nova-chat-history:local-dev';

function loadStoredChats(): ChatEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? (JSON.parse(raw) as StoredChat[]) : [];
    return parsed.map(({ folderId, ...entry }) => ({ ...entry, projectId: entry.projectId ?? folderId }));
  } catch {
    return [];
  }
}

function storeChats(chats: ChatEntry[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(chats));
  } catch {
    /* quota exceeded — the titles just will not be remembered */
  }
}

/* The move from folders to projects must happen once per page load, whatever
   React does with effects in development. */
let migration: Promise<MigrationResult> | null = null;

function runMigration(folders: LegacyFolder[], chats: ChatEntry[]): Promise<MigrationResult> {
  if (!migration) {
    const chatFolders: Record<string, string> = {};
    for (const chat of chats) if (chat.projectId) chatFolders[chat.id] = chat.projectId;
    migration = migrateFolders({
      folders,
      chatFolders,
      createProject: api.createProject,
      updateProject: api.updateProject,
      assignChat: api.setChatProject,
      isUnavailable: api.isUnavailable,
    }).then((result) => {
      writeLegacyFolders(localStorage, result.remaining);
      return result;
    });
  }
  return migration;
}

interface Workspace {
  chats: ChatEntry[];
  /** False until the chat list has arrived (or failed to). */
  chatsLoaded: boolean;
  projects: WorkspaceProject[];
  projectsLoaded: boolean;
  /** The projects API did not answer; projects are kept in this browser for now. */
  projectsOffline: boolean;
  refreshProjects: () => Promise<void>;
  createProject: (data: { name: string; color: string | null }) => Promise<WorkspaceProject>;
  updateProject: (
    id: string,
    data: { name?: string; color?: string | null; instructions?: string },
  ) => Promise<WorkspaceProject>;
  deleteProject: (id: string, forget: boolean) => Promise<void>;
  /** File a chat under a project, or take it out with `null`. */
  moveChat: (chatId: string, projectId: string | null) => Promise<void>;
  renameChat: (chatId: string, title: string) => void;
  /** Resolves to whether the chat is gone. */
  deleteChat: (chatId: string, forget: boolean) => Promise<boolean>;
  /** Add a chat to the list, or update the one that is there. */
  upsertChat: (entry: Pick<ChatEntry, 'id' | 'messageCount'> & { title: string; projectId?: string }) => void;
  /** Drop a chat from the list without touching the server. */
  forgetChatLocally: (chatId: string) => void;
  /** True the first time it is asked about a chat: the caller may generate its title. */
  claimTitle: (chatId: string) => boolean;
}

const WorkspaceContext = createContext<Workspace | null>(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useWorkspace(): Workspace {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within <WorkspaceProvider>');
  return ctx;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [chats, setChats] = useState<ChatEntry[]>([]);
  const [chatsLoaded, setChatsLoaded] = useState(false);
  const [apiProjects, setApiProjects] = useState<Project[]>([]);
  const [localFolders, setLocalFolders] = useState<LegacyFolder[]>(() => readLegacyFolders(localStorage));
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [projectsOffline, setProjectsOffline] = useState(false);
  const titled = useRef<Set<string>>(new Set());

  /* ── Chats ──────────────────────────────────────────────── */

  useEffect(() => {
    const saved = loadStoredChats();
    for (const entry of saved) titled.current.add(entry.id);

    // The backend is the source of truth for which chats exist; the browser
    // only enriches titles. Merging both means past chats show up even on a
    // fresh browser.
    api
      .listSessions()
      .then((sessions) => {
        const localById = new Map(saved.map((e) => [e.id, e]));
        const merged: ChatEntry[] = sessions.map((s) => {
          const local = localById.get(s.session_id);
          return {
            id: s.session_id,
            // A title saved before chats were named after the typed words is
            // the raw attachment text: the API's own title replaces it.
            title: local && !local.title.startsWith('[Attached files]') ? local.title : s.title,
            messageCount: s.message_count,
            createdAt: local?.createdAt ?? Math.round(s.created_at * 1000),
            // An API that knows about projects answers with the field, null
            // included; an older one leaves the browser's own filing in place.
            projectId: s.project_id ?? local?.projectId,
          };
        });
        const onServer = new Set(sessions.map((s) => s.session_id));
        const localOnly = saved.filter((e) => !onServer.has(e.id));
        // Chats that already exist keep their title — opening one must never
        // generate a new one.
        for (const s of sessions) titled.current.add(s.session_id);
        setChats((current) => {
          // Anything started while the list was loading stays at the top.
          const known = new Set([...merged, ...localOnly].map((e) => e.id));
          return [...current.filter((e) => !known.has(e.id)), ...merged, ...localOnly];
        });
      })
      .catch(() => {
        // Backend unreachable — fall back to what this browser remembers.
        setChats((current) => {
          const known = new Set(current.map((e) => e.id));
          return [...current, ...saved.filter((e) => !known.has(e.id))];
        });
      })
      .finally(() => setChatsLoaded(true));
  }, []);

  useEffect(() => {
    if (chats.length > 0) storeChats(chats);
  }, [chats]);

  /* ── Projects ───────────────────────────────────────────── */

  const refreshProjects = useCallback(async () => {
    try {
      let list = await api.listProjects();
      setProjectsOffline(false);

      // Folders from the old interface (or projects made while offline) move
      // to the API the first time it answers.
      const folders = readLegacyFolders(localStorage);
      if (folders.length > 0) {
        const result = await runMigration(folders, loadStoredChats());
        migration = null;
        const known = new Set(list.map((p) => p.id));
        list = [...list, ...result.created.filter((p) => !known.has(p.id))];
        setLocalFolders(result.remaining);
        if (Object.keys(result.idMap).length > 0) {
          setChats((prev) =>
            prev.map((e) => (e.projectId && result.idMap[e.projectId] ? { ...e, projectId: result.idMap[e.projectId] } : e)),
          );
        }
      }
      setApiProjects(list);
    } catch (err) {
      if (!api.isUnavailable(err)) console.error('Could not load projects', err);
      setProjectsOffline(true);
    } finally {
      setProjectsLoaded(true);
    }
  }, []);

  useEffect(() => {
    // Loading from the API on mount is the point of this effect.
     
    void refreshProjects();
  }, [refreshProjects]);

  const projects = useMemo<WorkspaceProject[]>(() => {
    const count = (id: string) => chats.filter((c) => c.projectId === id).length;
    return [
      ...apiProjects.map((p) => ({ ...p, chat_count: count(p.id) })),
      ...localFolders.map((f) => localProject(f, count(f.id))),
    ];
  }, [apiProjects, localFolders, chats]);

  const isLocal = useCallback((id: string) => localFolders.some((f) => f.id === id), [localFolders]);

  const saveLocalFolders = useCallback((update: (prev: LegacyFolder[]) => LegacyFolder[]) => {
    setLocalFolders((prev) => {
      const next = update(prev);
      writeLegacyFolders(localStorage, next);
      return next;
    });
  }, []);

  const createProject = useCallback<Workspace['createProject']>(
    async (data) => {
      try {
        const project = await api.createProject(data);
        setApiProjects((prev) => [...prev, project]);
        setProjectsOffline(false);
        return project;
      } catch (err) {
        if (!api.isUnavailable(err)) throw err;
        // Keep working: the project lives here until the API can take it.
        const folder: LegacyFolder = { id: crypto.randomUUID(), name: data.name, color: data.color };
        saveLocalFolders((prev) => [...prev, folder]);
        setProjectsOffline(true);
        return localProject(folder, 0);
      }
    },
    [saveLocalFolders],
  );

  const updateProject = useCallback<Workspace['updateProject']>(
    async (id, data) => {
      if (isLocal(id)) {
        let updated: LegacyFolder | undefined;
        saveLocalFolders((prev) =>
          prev.map((f) => {
            if (f.id !== id) return f;
            updated = { ...f, ...data };
            return updated;
          }),
        );
        return localProject(updated ?? { id, name: data.name ?? '' }, 0);
      }
      const project = await api.updateProject(id, data);
      setApiProjects((prev) => prev.map((p) => (p.id === id ? project : p)));
      return project;
    },
    [isLocal, saveLocalFolders],
  );

  const deleteProject = useCallback<Workspace['deleteProject']>(
    async (id, forget) => {
      if (isLocal(id)) saveLocalFolders((prev) => prev.filter((f) => f.id !== id));
      else {
        await api.deleteProject(id, forget);
        setApiProjects((prev) => prev.filter((p) => p.id !== id));
      }
      // Or the next message of a chat started there is refused: "Project not found".
      chatRuns.dropProject(id);
      setChats((prev) => prev.map((e) => (e.projectId === id ? { ...e, projectId: undefined } : e)));
    },
    [isLocal, saveLocalFolders],
  );

  const moveChat = useCallback<Workspace['moveChat']>(
    async (chatId, projectId) => {
      const before = chats.find((e) => e.id === chatId)?.projectId;
      if (before === (projectId ?? undefined)) return;
      const place = (target: string | undefined) =>
        setChats((prev) => prev.map((e) => (e.id === chatId ? { ...e, projectId: target } : e)));

      place(projectId ?? undefined);
      // Filed by hand from here on: the next message must not send the chat
      // back to the project it was started in.
      chatRuns.setSessionProject(chatId, null);
      // The server only knows its own projects: filing under one that lives in
      // this browser means "in no project" as far as it is concerned.
      const serverTarget = projectId && !isLocal(projectId) ? projectId : null;
      const serverBefore = before && !isLocal(before) ? before : null;
      if (serverTarget === serverBefore) return;
      try {
        await api.setChatProject(chatId, serverTarget);
      } catch (err) {
        // A chat that was never sent has nothing on the server to move, and an
        // older API has no such endpoint: the browser's own filing stands.
        if (api.isUnavailable(err)) return;
        place(before);
        throw err;
      }
    },
    [chats, isLocal],
  );

  const renameChat = useCallback<Workspace['renameChat']>((chatId, title) => {
    setChats((prev) => prev.map((e) => (e.id === chatId ? { ...e, title } : e)));
  }, []);

  const deleteChat = useCallback<Workspace['deleteChat']>(async (chatId, forget) => {
    // Cancel first: a generation left running would persist the session again
    // right after it was deleted, and the chat would come back on its own.
    if (chatRuns.getRun(chatId).isLoading) await chatRuns.stop(chatId);
    chatRuns.discard(chatId);
    try {
      await api.deleteChat(chatId, forget);
    } catch (err) {
      // The server still has it, so the sidebar keeps it: removing it here
      // only for it to come back on the next reload reads as a ghost chat.
      console.error('Could not delete chat', chatId, err);
      return false;
    }
    setChats((prev) => {
      const next = prev.filter((e) => e.id !== chatId);
      if (next.length === 0) storeChats(next);
      return next;
    });
    return true;
  }, []);

  const upsertChat = useCallback<Workspace['upsertChat']>((entry) => {
    setChats((prev) => {
      const index = prev.findIndex((e) => e.id === entry.id);
      if (index >= 0) {
        if (prev[index].messageCount === entry.messageCount) return prev;
        const updated = [...prev];
        updated[index] = { ...updated[index], messageCount: entry.messageCount };
        return updated;
      }
      return [{ ...entry, createdAt: Date.now() }, ...prev];
    });
  }, []);

  const forgetChatLocally = useCallback<Workspace['forgetChatLocally']>((chatId) => {
    setChats((prev) => prev.filter((e) => e.id !== chatId));
  }, []);

  const claimTitle = useCallback<Workspace['claimTitle']>((chatId) => {
    if (titled.current.has(chatId)) return false;
    titled.current.add(chatId);
    return true;
  }, []);

  const value = useMemo<Workspace>(
    () => ({
      chats,
      chatsLoaded,
      projects,
      projectsLoaded,
      projectsOffline,
      refreshProjects,
      createProject,
      updateProject,
      deleteProject,
      moveChat,
      renameChat,
      deleteChat,
      upsertChat,
      forgetChatLocally,
      claimTitle,
    }),
    [chats, chatsLoaded, projects, projectsLoaded, projectsOffline, refreshProjects, createProject, updateProject, deleteProject, moveChat, renameChat, deleteChat, upsertChat, forgetChatLocally, claimTitle],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
