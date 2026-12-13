import { NO_PASSWORD_MANAGER } from '@/components/ui/Field';
import { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { FolderInput, FolderMinus, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '@/components/ui/Menu';
import { useI18n } from '@/lib/i18n';
import { projectColour, type WorkspaceProject } from '@/lib/projects';
import type { ChatEntry } from '@/state/workspace';
import { cn } from '@/lib/utils';
import { setDraggedChat } from './dragChat';

function InlineRename({ value, label, onConfirm, onCancel }: {
  value: string;
  label: string;
  onConfirm: (v: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.select();
  }, []);

  const submit = () => {
    const trimmed = text.trim();
    if (trimmed && trimmed !== value) onConfirm(trimmed);
    else onCancel();
  };

  return (
    <input
      {...NO_PASSWORD_MANAGER}
      ref={inputRef}
      value={text}
      aria-label={label}
      onChange={(e) => setText(e.target.value)}
      onBlur={submit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') submit();
        if (e.key === 'Escape') onCancel();
      }}
      className="h-9 w-full rounded-lg border border-accent-text bg-surface px-2.5 text-sm text-fg"
    />
  );
}

interface ChatRowProps {
  entry: ChatEntry;
  isRunning: boolean;
  projects: WorkspaceProject[];
  onRename: (title: string) => void;
  onMove: (projectId: string | null) => void;
  onDelete: () => void;
}

/** A chat in the sidebar: a link to it, and a menu with what can be done to it. */
export function ChatRow({ entry, isRunning, projects, onRename, onMove, onDelete }: ChatRowProps) {
  const { t } = useI18n();
  const [renaming, setRenaming] = useState(false);

  if (renaming) {
    return (
      <InlineRename
        value={entry.title}
        label={t('side.renameChat')}
        onConfirm={(title) => {
          onRename(title);
          setRenaming(false);
        }}
        onCancel={() => setRenaming(false)}
      />
    );
  }

  return (
    <div className="group/chat relative">
      <NavLink
        to={`/chat/${entry.id}`}
        draggable
        onDragStart={(e) => setDraggedChat(e, entry.id)}
        className={({ isActive }) =>
          cn(
            'flex h-9 items-center gap-2 rounded-lg pl-2.5 pr-9 text-sm transition-colors',
            isActive ? 'bg-muted font-medium text-fg' : 'text-fg-muted hover:bg-muted hover:text-fg',
          )
        }
      >
        <span className="min-w-0 flex-1 truncate">{entry.title}</span>
        {isRunning && (
          <span className="flex shrink-0 items-center" role="img" aria-label={t('side.generating')} title={t('side.generating')}>
            <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
          </span>
        )}
      </NavLink>

      <Menu
        label={t('side.chatActions', { title: entry.title })}
        trigger={(props) => (
          <button
            {...props}
            type="button"
            aria-label={t('side.chatActions', { title: entry.title })}
            className="absolute right-1 top-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-fg-muted opacity-0 transition-opacity hover:bg-muted-strong hover:text-fg focus-visible:opacity-100 group-hover/chat:opacity-100 data-[open=true]:opacity-100 max-md:opacity-100"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden />
          </button>
        )}
      >
        <MenuItem icon={<Pencil className="h-4 w-4" />} onSelect={() => setRenaming(true)}>
          {t('common.rename')}
        </MenuItem>
        {projects.length > 0 && (
          <>
            <MenuSeparator />
            <MenuLabel>
              <span className="flex items-center gap-1.5">
                <FolderInput className="h-3.5 w-3.5" aria-hidden /> {t('side.moveTo')}
              </span>
            </MenuLabel>
            {projects.map((project) => (
              <MenuItem
                key={project.id}
                checked={entry.projectId === project.id}
                icon={<span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: projectColour(project.color) }} />}
                onSelect={() => onMove(project.id)}
              >
                {project.name}
              </MenuItem>
            ))}
            {entry.projectId && (
              <MenuItem icon={<FolderMinus className="h-4 w-4" />} onSelect={() => onMove(null)}>
                {t('side.removeFromProject')}
              </MenuItem>
            )}
          </>
        )}
        <MenuSeparator />
        <MenuItem danger icon={<Trash2 className="h-4 w-4" />} onSelect={onDelete}>
          {t('common.delete')}
        </MenuItem>
      </Menu>
    </div>
  );
}
