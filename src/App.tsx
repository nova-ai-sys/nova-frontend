import { Suspense, lazy, useMemo } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { RouteTransitionContext, useRouteTransition } from '@/hooks/useRouteTransition';
import { AppShell } from '@/components/layout/AppShell';
import { ChatPage } from '@/pages/ChatPage';
import { ProjectsPage } from '@/components/projects/ProjectsPage';
import { ProjectPage } from '@/components/projects/ProjectPage';
import { BrainPage } from '@/components/brain/BrainPage';
import { ReviewPage } from '@/components/review/ReviewPage';
import { AutomationsPage } from '@/components/automations/AutomationsPage';
import { InboxPage } from '@/components/inbox/InboxPage';
import { ConnectionsPage } from '@/components/connections/ConnectionsPage';
import { PersonalisationPage } from '@/components/personalisation/PersonalisationPage';
import { SettingsPage } from '@/components/settings/SettingsPage';
import { Spinner } from '@/components/ui/Spinner';

/**
 * The docs render Markdown at runtime, which pulls in react-markdown and
 * highlight.js — around 350 kB that someone who came to chat should never
 * download. Splitting the route keeps that weight behind the one navigation
 * that needs it.
 */
const DocsPage = lazy(() =>
  import('@/pages/DocsPage').then((m) => ({ default: m.DocsPage })),
);

function DocsRoute() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-canvas">
          <Spinner />
        </div>
      }
    >
      <DocsPage />
    </Suspense>
  );
}

export default function App() {
  // The routes render `shown`, which waits out the old screen's fade-out; the
  // shell fades its content area and keeps the sidebar on the live location.
  const live = useLocation();
  const { shown, fading, enter } = useRouteTransition();
  const transition = useMemo(() => ({ fading, enter, live }), [fading, enter, live]);
  return (
    <RouteTransitionContext.Provider value={transition}>
      <Routes location={shown}>
        {/* Everything inside the shell shares the sidebar. One section per
            route, each owned by one folder under `components/`. */}
        <Route element={<AppShell />}>
          {/* The app opens on a new chat: one that has not been started yet
              has no id to put in the URL, so it lives at the root until the
              first message is sent. */}
          <Route path="/" element={<ChatPage />} />
          <Route path="/chat/:sessionId" element={<ChatPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:projectId" element={<ProjectPage />} />
          <Route path="/brain" element={<BrainPage />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/routines" element={<AutomationsPage />} />
          <Route path="/inbox" element={<InboxPage />} />
          <Route path="/connections" element={<ConnectionsPage />} />
          <Route path="/personalisation" element={<PersonalisationPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/:tab" element={<SettingsPage />} />
        </Route>

        {/* The old address of a new chat, kept for bookmarks and history:
            the query (a project) and the state (a draft) come along. */}
        <Route path="/new-chat" element={<NewChatRedirect />} />
        <Route path="/chat" element={<Navigate to="/" replace />} />
        {/* Routines were called automations; old links and bookmarks still work. */}
        <Route path="/automations" element={<Navigate to="/routines" replace />} />
        <Route path="/docs" element={<Navigate to="/docs/setup" replace />} />
        <Route path="/docs/:slug" element={<DocsRoute />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </RouteTransitionContext.Provider>
  );
}

/** `/new-chat?…` → `/?…`, keeping the query and the navigation state. */
function NewChatRedirect() {
  const location = useLocation();
  return <Navigate to={{ pathname: '/', search: location.search }} state={location.state} replace />;
}
