import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { ChevronRight, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { Menu, MenuItem, MenuSeparator } from '@/components/ui/Menu';
import { useI18n } from '@/lib/i18n';
import { projectColour, type WorkspaceProject } from '@/lib/projects';
import type { ChatEntry } from '@/state/workspace';
import { cn } from '@/lib/utils';
import { ChatRow } from './ChatRow';
import { useChatDrop } from './useChatDrop';

interface ProjectItemProps {
  project: WorkspaceProject;
  chats: ChatEntry[];
  allProjects: WorkspaceProject[];
  running: Set<string>;
  /** Open by default when the chat on screen belongs to this project. */
  containsActive: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onRenameChat: (chatId: string, title: string) => void;
  onMoveChat: (chatId: string, projectId: string | null) => void;
  onDeleteChat: (chat: ChatEntry) => void;
}

/** A project in the sidebar: a link to its page, and its chats underneath. */
export function ProjectItem({
  project, chats, allProjects, running, containsActive,
  onEdit, onDelete, onRenameChat, onMoveChat, onDeleteChat,
}: ProjectItemProps) {
  const { t } = useI18n();
  const [openByHand, setOpenByHand] = useState<boolean | null>(null);
  const open = openByHand ?? containsActive;
  const drop = useChatDrop((chatId) => {
    onMoveChat(chatId, project.id);
    setOpenByHand(true);
  });
  const anyRunning = chats.some((c) => running.has(c.id));

  return (
    <li
      {...drop.handlers}
      className={cn('rounded-lg transition-colors', drop.over && 'bg-accent-soft outline outline-1 outline-accent-line')}
    >
      <div className="group/project relative flex items-center">
        <button
          type="button"
          onClick={() => setOpenByHand(!open)}
          aria-expanded={open}
          aria-label={t(open ? 'side.hideChats' : 'side.showChats', { name: project.name })}
          className="absolute left-0.5 top-1 z-10 flex h-7 w-6 cursor-pointer items-center justify-center rounded-md text-fg-subtle hover:bg-muted-strong hover:text-fg"
        >
          <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-90')} aria-hidden />
        </button>
        <NavLink
          to={`/projects/${project.id}`}
          className={({ isActive }) =>
            cn(
              'flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-lg pl-8 pr-9 text-sm transition-colors',
              isActive ? 'bg-muted font-medium text-fg' : 'text-fg-muted hover:bg-muted hover:text-fg',
            )
          }
        >
          <span
            aria-hidden
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: projectColour(project.color) }}
          />
          <span className="min-w-0 flex-1 truncate">{project.name}</span>
          {anyRunning && !open && <span aria-hidden className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-accent" />}
        </NavLink>
        <Menu
          label={t('side.projectActions', { name: project.name })}
          trigger={(props) => (
            <button
              {...props}
              type="button"
              aria-label={t('side.projectActions', { name: project.name })}
              className="absolute right-1 top-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-fg-muted opacity-0 transition-opacity hover:bg-muted-strong hover:text-fg focus-visible:opacity-100 group-hover/project:opacity-100 data-[open=true]:opacity-100 max-md:opacity-100"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden />
            </button>
          )}
        >
          <MenuItem icon={<Pencil className="h-4 w-4" />} onSelect={onEdit}>
            {t('proj.edit')}
          </MenuItem>
          <MenuSeparator />
          <MenuItem danger icon={<Trash2 className="h-4 w-4" />} onSelect={onDelete}>
            {t('common.delete')}
          </MenuItem>
        </Menu>
      </div>

      {open && (
        <ul className="ml-4 border-l border-line pl-2 pt-0.5">
          {chats.map((chat) => (
            <li key={chat.id}>
              <ChatRow
                entry={chat}
                isRunning={running.has(chat.id)}
                projects={allProjects}
                onRename={(title) => onRenameChat(chat.id, title)}
                onMove={(projectId) => onMoveChat(chat.id, projectId)}
                onDelete={() => onDeleteChat(chat)}
              />
            </li>
          ))}
          {chats.length === 0 && <li className="px-2.5 py-2 text-xs text-fg-subtle">{t('side.noProjectChats')}</li>}
        </ul>
      )}
    </li>
  );
}
