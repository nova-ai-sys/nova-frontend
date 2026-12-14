import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChatArea } from '@/components/chat/ChatArea';
import { useChat } from '@/hooks/useChat';
import { generateSessionId } from '@/lib/utils';
import * as chatRuns from '@/lib/chatRuns';
import { generateTitle } from '@/lib/api';
import { titleSource } from '@/lib/attachments';
import { useWorkspace } from '@/state/workspace';

const DEFAULT_TITLE = 'NOVA — AI Agent';

export function ChatPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { sessionId: sessionIdParam } = useParams<{ sessionId?: string }>();
  const [searchParams] = useSearchParams();
  const { chats, chatsLoaded, projects, upsertChat, renameChat, forgetChatLocally, claimTitle } = useWorkspace();

  // The URL is the source of truth for which chat is open, so reloading (or
  // sharing a link) lands back on the same conversation.
  //
  // An unstarted chat holds its id locally without putting it in the URL: an
  // address bar full of uuids for conversations that were never sent is noise,
  // and the id only becomes meaningful — shareable, reloadable — once there is
  // something behind it. The first send puts it there.
  const [draftId, setDraftId] = useState(generateSessionId);
  const activeSessionId = sessionIdParam ?? draftId;
  const isDraft = !sessionIdParam;

  // Every arrival at the root is a fresh conversation. Without this, choosing
  // "New chat" from an open chat would show the same conversation again,
  // because the page was already mounted and only the URL had changed.
  const draftLocation = useRef(location.key);
  useEffect(() => {
    if (sessionIdParam || draftLocation.current === location.key) return;
    draftLocation.current = location.key;
    // The URL is the external system this effect syncs from.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraftId(generateSessionId());
  }, [sessionIdParam, location.key]);

  // A chat started from a project page is filed under it from the first message.
  const draftProjectId = isDraft ? searchParams.get('project') : null;
  const draftProject = projects.find((p) => p.id === draftProjectId) ?? null;
  // Text to start the composer with, handed over in the navigation's state
  // (the inbox's "Continue in a chat"); kept out of the URL, which it would flood.
  const draftText = isDraft ? (location.state as { draft?: unknown } | null)?.draft : undefined;

  const {
    messages,
    isLoading,
    isLoadingHistory,
    historyUnavailable,
    error,
    streamingContent,
    streamingReasoning,
    streamingTools,
    statusMessage,
    plan,
    taskStates,
    send,
    stop,
    retry,
    editMessage,
    loadHistory,
  } = useChat(activeSessionId);

  // Latest chat list, read by the effect below without making it a dependency.
  const chatsRef = useRef(chats);
  useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);

  // Until the list has arrived, "not in the list" says nothing: on a reload of
  // /chat/:id it is still empty, and returning early then left the page on the
  // welcome screen for good.
  useEffect(() => {
    if (!chatsLoaded) return;
    if (!chatsRef.current.some((e) => e.id === activeSessionId)) return;

    loadHistory().then((result) => {
      if (result === 'empty') forgetChatLocally(activeSessionId);
    });
  }, [loadHistory, activeSessionId, chatsLoaded, forgetChatLocally]);

  const sessionJustChanged = useRef(false);
  useEffect(() => {
    sessionJustChanged.current = true;
  }, [activeSessionId]);

  // Name the browser tab after the open conversation, so several NOVA tabs
  // are told apart without switching to them.
  const activeChat = chats.find((e) => e.id === activeSessionId);
  useEffect(() => {
    document.title = activeChat?.title ? `${activeChat.title} — NOVA` : DEFAULT_TITLE;
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [activeChat?.title]);

  // The sidebar entry mirrors the conversation as it streams in.
  const draftProjectRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (messages.length === 0) return;
    if (sessionJustChanged.current) {
      sessionJustChanged.current = false;
      return;
    }

    const firstUserMsg = messages.find((m) => m.role === 'user');
    if (!firstUserMsg) return;

    // The title comes from what was typed, never from an attached file's text.
    const opening = titleSource(firstUserMsg.content);

    upsertChat({
      id: activeSessionId,
      title: opening.slice(0, 50) + (opening.length > 50 ? '…' : ''),
      messageCount: messages.length,
      projectId: draftProjectRef.current,
    });

    if (
      messages.filter((m) => m.role === 'user').length === 1 &&
      messages.some((m) => m.role === 'assistant') &&
      claimTitle(activeSessionId)
    ) {
      const sid = activeSessionId;
      generateTitle(opening).then((aiTitle) => renameChat(sid, aiTitle));
    }
  }, [messages, activeSessionId, upsertChat, claimTitle, renameChat]);

  /**
   * The first message is what actually creates the chat.
   *
   * The send goes out against the id this page already holds, so nothing waits
   * on the navigation — the URL catching up is a cosmetic follow-up, not a
   * step the request depends on. `replace`, not push: the empty new chat at / is
   * not a step worth going back to.
   */
  const handleSend = useCallback(
    (message: string, files?: Parameters<typeof send>[1]) => {
      if (isDraft) {
        draftProjectRef.current = draftProject?.id;
        // A project that only exists in this browser is not one the API knows.
        chatRuns.setSessionProject(activeSessionId, draftProject && !draftProject.local ? draftProject.id : null);
      }
      send(message, files);
      if (isDraft) navigate(`/chat/${activeSessionId}`, { replace: true });
    },
    [send, isDraft, draftProject, activeSessionId, navigate],
  );

  const project = draftProject ?? projects.find((p) => p.id === activeChat?.projectId) ?? null;

  return (
    <ChatArea
      messages={messages}
      isLoading={isLoading}
      isLoadingHistory={isLoadingHistory}
      historyUnavailable={historyUnavailable}
      error={error}
      streamingContent={streamingContent}
      streamingReasoning={streamingReasoning}
      streamingTools={streamingTools}
      statusMessage={statusMessage}
      plan={plan}
      taskStates={taskStates}
      onSend={handleSend}
      onStop={stop}
      onRetry={retry}
      onEditMessage={editMessage}
      sessionId={activeSessionId}
      onActionResolved={() => void loadHistory()}
      project={project}
      draftText={typeof draftText === 'string' ? draftText : undefined}
    />
  );
}
