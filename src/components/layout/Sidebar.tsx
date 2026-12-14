import { useMemo, useState } from 'react';
import { Link, useLocation, useMatch, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Brain,
  CalendarClock,
  FolderKanban,
  Inbox,
  ListChecks,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  Settings,
  SlidersHorizontal,
  SquarePen,
  X,
} from 'lucide-react';
import { NovaLogo } from '@/components/ui/NovaLogo';
import { CountBadge } from '@/components/ui/Tabs';
import { ThemeSwitch } from '@/components/ui/ThemeSwitch';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/lib/i18n';
import { errorMessage } from '@/lib/api';
import { useRunningSessions } from '@/hooks/useRunningSessions';
import { useReviewCount } from '@/hooks/useReviewCount';
import { useInboxCount } from '@/hooks/useInboxCount';
import type { WorkspaceProject } from '@/lib/projects';
import { useWorkspace, type ChatEntry } from '@/state/workspace';
import { cn } from '@/lib/utils';
import { APP_VERSION, isBeta, shortVersion } from '@/lib/release';
import { NavItem } from './sidebar/NavItem';
import { ChatRow } from './sidebar/ChatRow';
import { ProjectItem } from './sidebar/ProjectItem';
import { useChatDrop } from './sidebar/useChatDrop';
import { sideFade } from './sidebar/sideFade';
import { ProjectDialog } from './ProjectDialog';
import { DeleteChatDialog, DeleteProjectDialog } from './DeleteDialogs';

interface SidebarProps {
  /** Desktop only: show the icons alone. */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** Phone only: the sidebar is a drawer and this closes it. */
  onCloseDrawer?: () => void;
}

const ICON = 'h-4 w-4';

/**
 * The one sidebar: where to go (the sections), then what you were doing
 * (projects and recent chats), then how NOVA is set up.
 */
export function Sidebar({ collapsed = false, onToggleCollapsed, onCloseDrawer }: SidebarProps) {
  const { t } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { chats, projects, renameChat, moveChat } = useWorkspace();
  const running = useRunningSessions();
  const runningSet = useMemo(() => new Set(running), [running]);
  const reviewCount = useReviewCount();
  const inboxCount = useInboxCount();
  const activeChatId = useMatch('/chat/:sessionId')?.params.sessionId;

  const [projectDialog, setProjectDialog] = useState<{ open: boolean; project: WorkspaceProject | null }>({
    open: false,
    project: null,
  });
  const [deletingChat, setDeletingChat] = useState<ChatEntry | null>(null);
  const [deletingProject, setDeletingProject] = useState<WorkspaceProject | null>(null);

  const projectIds = useMemo(() => new Set(projects.map((p) => p.id)), [projects]);
  // A chat filed under a project that no longer exists is simply a recent chat.
  const loose = chats.filter((c) => !c.projectId || !projectIds.has(c.projectId));

  const handleMove = (chatId: string, projectId: string | null) => {
    moveChat(chatId, projectId).catch((err) => toast(errorMessage(err, t('side.moveError')), 'error'));
  };

  const recentDrop = useChatDrop((chatId) => handleMove(chatId, null));

  return (
    <div className="flex h-full flex-col">
      {/* Brand */}
      {/* Collapsing, the brand shrinks to nothing (clipped and fading) and
          the toggle rides the closing edge until it sits over the icons. */}
      <div className="flex h-14 shrink-0 items-center px-2 max-md:mt-[env(safe-area-inset-top)]">
        <Link
          to="/"
          className={cn('min-w-0 flex-1 overflow-hidden whitespace-nowrap rounded-lg', sideFade(collapsed))}
        >
          <span className="flex items-center gap-2.5 pl-2">
            <NovaLogo />
            <span className="text-[15px] font-semibold tracking-wide text-fg">NOVA</span>
          </span>
        </Link>
        {onToggleCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={t(collapsed ? 'nav.expand' : 'nav.collapse')}
            title={t(collapsed ? 'nav.expand' : 'nav.collapse')}
            aria-expanded={!collapsed}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-muted hover:text-fg"
          >
            {collapsed ? <PanelLeftOpen className={ICON} aria-hidden /> : <PanelLeftClose className={ICON} aria-hidden />}
          </button>
        )}
        {onCloseDrawer && (
          <button
            type="button"
            onClick={onCloseDrawer}
            aria-label={t('nav.closeMenu')}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-muted hover:text-fg"
          >
            <X className={ICON} aria-hidden />
          </button>
        )}
      </div>

      {/* Sections */}
      <nav aria-label={t('nav.main')} className="flex shrink-0 flex-col gap-0.5 px-2">
        <NavItem to="/" icon={<SquarePen className={ICON} />} label={t('nav.newChat')} collapsed={collapsed} active={false} />
        <NavItem to="/projects" icon={<FolderKanban className={ICON} />} label={t('nav.projects')} collapsed={collapsed} />
        <NavItem to="/brain" icon={<Brain className={ICON} />} label={t('nav.brain')} collapsed={collapsed} />
        <NavItem
          to="/review"
          icon={<ListChecks className={ICON} />}
          label={t('review.nav')}
          collapsed={collapsed}
          trailing={
            reviewCount > 0 ? (
              <span className="flex shrink-0 items-center" title={t('nav.reviewsOpen', { n: reviewCount })}>
                <CountBadge count={reviewCount} />
                <span className="sr-only">{t('nav.reviewsOpen', { n: reviewCount })}</span>
              </span>
            ) : undefined
          }
        />
        <NavItem
          to="/inbox"
          icon={<Inbox className={ICON} />}
          label={t('inbox.nav')}
          collapsed={collapsed}
          trailing={
            inboxCount > 0 ? (
              <span className="flex shrink-0 items-center" title={t('inbox.unreadCount', { n: inboxCount })}>
                <CountBadge count={inboxCount} />
                <span className="sr-only">{t('inbox.unreadCount', { n: inboxCount })}</span>
              </span>
            ) : undefined
          }
        />
        <NavItem to="/routines" icon={<CalendarClock className={ICON} />} label={t('nav.automations')} collapsed={collapsed} />
        <NavItem to="/connections" icon={<Plug className={ICON} />} label={t('nav.connections')} collapsed={collapsed} />
        <NavItem
          to="/personalisation"
          icon={<SlidersHorizontal className={ICON} />}
          label={t('nav.personalisation')}
          collapsed={collapsed}
        />
      </nav>

      {/* Projects and chats */}
      {/* Laid out at the expanded width always, so collapsing clips the list
          rather than squeezing it. */}
      <div className={cn('mt-3 min-h-0 flex-1 overflow-hidden', sideFade(collapsed))}>
        <div className={cn('h-full overflow-y-auto px-2 pb-3 scrollbar-thin', onToggleCollapsed ? 'w-[17rem]' : 'w-full')}>
          <section aria-labelledby="side-projects">
            <div className="flex h-8 items-center justify-between pl-2.5 pr-1">
              <h2 id="side-projects" className="text-xs font-medium text-fg-subtle">
                {t('side.projects')}
              </h2>
              <button
                type="button"
                onClick={() => setProjectDialog({ open: true, project: null })}
                aria-label={t('proj.new')}
                title={t('proj.new')}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-muted hover:text-fg"
              >
                <Plus className={ICON} aria-hidden />
              </button>
            </div>
            {projects.length > 0 && (
              <ul className="flex flex-col gap-0.5">
                {projects.map((project) => {
                  const projectChats = chats.filter((c) => c.projectId === project.id);
                  return (
                    <ProjectItem
                      key={project.id}
                      project={project}
                      chats={projectChats}
                      allProjects={projects}
                      running={runningSet}
                      containsActive={projectChats.some((c) => c.id === activeChatId)}
                      onEdit={() => setProjectDialog({ open: true, project })}
                      onDelete={() => setDeletingProject(project)}
                      onRenameChat={renameChat}
                      onMoveChat={handleMove}
                      onDeleteChat={setDeletingChat}
                    />
                  );
                })}
              </ul>
            )}
          </section>

          <section
            aria-labelledby="side-recent"
            {...recentDrop.handlers}
            className={cn('mt-3 rounded-lg', recentDrop.over && 'bg-muted outline outline-1 outline-line-strong')}
          >
            <h2 id="side-recent" className="flex h-8 items-center px-2.5 text-xs font-medium text-fg-subtle">
              {t('side.recent')}
            </h2>
            {recentDrop.over && <p className="px-2.5 pb-2 text-xs text-fg-muted">{t('side.dropHere')}</p>}
            {loose.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-fg-subtle">{t('side.noChats')}</p>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {loose.map((chat) => (
                  <li key={chat.id}>
                    <ChatRow
                      entry={chat}
                      isRunning={runningSet.has(chat.id)}
                      projects={projects}
                      onRename={(title) => renameChat(chat.id, title)}
                      onMove={(projectId) => handleMove(chat.id, projectId)}
                      onDelete={() => setDeletingChat(chat)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Set-up */}
      <div className="flex shrink-0 flex-col gap-0.5 border-t border-line p-2 max-md:pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        <NavItem to="/docs" icon={<BookOpen className={ICON} />} label={t('nav.docs')} collapsed={collapsed} />
        <NavItem to="/settings" icon={<Settings className={ICON} />} label={t('nav.settings')} collapsed={collapsed} />
        {/* Kept in the flow when collapsed too, so the icons above never jump. */}
        <div className={cn(
            'flex items-center justify-between gap-2 px-2.5 pt-1.5',
            onToggleCollapsed && 'w-[16rem]',
            sideFade(collapsed),
          )}>
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-fg-subtle">
            <span className="truncate" title={`v${APP_VERSION}`}>v{shortVersion()}</span>
            {isBeta() && (
              <span
                title={t('nav.betaHint')}
                className="shrink-0 rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-accent-text"
              >
                {t('nav.beta')}
              </span>
            )}
          </span>
          <ThemeSwitch iconsOnly />
        </div>
      </div>

      <ProjectDialog
        open={projectDialog.open}
        project={projectDialog.project}
        onClose={() => setProjectDialog((prev) => ({ ...prev, open: false }))}
        onSaved={(project) => {
          if (!projectDialog.project) navigate(`/projects/${project.id}`);
        }}
      />
      <DeleteChatDialog
        chat={deletingChat}
        onClose={() => setDeletingChat(null)}
        onDeleted={(chat) => {
          if (chat.id === activeChatId) navigate('/');
        }}
      />
      <DeleteProjectDialog
        project={deletingProject}
        onClose={() => setDeletingProject(null)}
        onDeleted={(project) => {
          if (location.pathname === `/projects/${project.id}`) navigate('/projects');
        }}
      />
    </div>
  );
}
