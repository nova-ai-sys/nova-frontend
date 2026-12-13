import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/lib/i18n';
import { errorMessage } from '@/lib/api';
import type { WorkspaceProject } from '@/lib/projects';
import { useWorkspace, type ChatEntry } from '@/state/workspace';

/** A tick box with a line of explanation under it. */
export function ForgetOption({ checked, onChange, label, hint }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-muted px-3.5 py-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-accent"
      />
      <span>
        <span className="block text-sm font-medium text-fg">{label}</span>
        <span className="mt-0.5 block text-xs text-fg-muted">{hint}</span>
      </span>
    </label>
  );
}

interface DeleteChatDialogProps {
  chat: ChatEntry | null;
  onClose: () => void;
  onDeleted?: (chat: ChatEntry) => void;
}

export function DeleteChatDialog({ chat, onClose, onDeleted }: DeleteChatDialogProps) {
  const { t } = useI18n();
  const { toast } = useToast();
  const { deleteChat } = useWorkspace();
  // Asked every time, and never remembered: forgetting cannot be undone, so
  // each dialog starts from "keep what NOVA learnt".
  const [forget, setForget] = useState(false);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setForget(false);
    onClose();
  };

  const confirm = async () => {
    if (!chat || busy) return;
    setBusy(true);
    const gone = await deleteChat(chat.id, forget);
    setBusy(false);
    if (!gone) {
      toast(t('side.deleteChat.error'), 'error');
      return;
    }
    onDeleted?.(chat);
    close();
  };

  return (
    <ConfirmDialog
      open={!!chat}
      onClose={close}
      onConfirm={confirm}
      title={t('side.deleteChat.title')}
      confirmLabel={forget ? t('projects.chatDelete.confirmForget') : t('projects.chatDelete.confirmKeep')}
      danger
      busy={busy}
    >
      <p>{t('side.deleteChat.body', { title: chat?.title ?? '' })}</p>
      <p>{t('projects.chatDelete.keepHint')}</p>
      <ForgetOption
        checked={forget}
        onChange={setForget}
        label={t('projects.chatDelete.forget')}
        hint={t('projects.chatDelete.forgetHint')}
      />
    </ConfirmDialog>
  );
}

interface DeleteProjectDialogProps {
  project: WorkspaceProject | null;
  onClose: () => void;
  onDeleted?: (project: WorkspaceProject) => void;
}

export function DeleteProjectDialog({ project, onClose, onDeleted }: DeleteProjectDialogProps) {
  const { t } = useI18n();
  const { toast } = useToast();
  const { deleteProject } = useWorkspace();
  const [forget, setForget] = useState(false);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setForget(false);
    onClose();
  };

  const confirm = async () => {
    if (!project || busy) return;
    setBusy(true);
    try {
      await deleteProject(project.id, forget);
      onDeleted?.(project);
      close();
    } catch (err) {
      toast(errorMessage(err, t('proj.deleteError')), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open={!!project}
      onClose={close}
      onConfirm={confirm}
      title={t('proj.delete.title', { name: project?.name ?? '' })}
      confirmLabel={t('proj.delete.confirm')}
      danger
      busy={busy}
    >
      <p>{t('proj.delete.body')}</p>
      {/* A project that only ever lived in this browser has no notes to forget. */}
      {project && !project.local && (
        <ForgetOption
          checked={forget}
          onChange={setForget}
          label={t('proj.delete.forget')}
          hint={t('proj.delete.forgetHint')}
        />
      )}
    </ConfirmDialog>
  );
}
