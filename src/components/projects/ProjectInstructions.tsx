import { useState } from 'react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { MarkdownEditor } from '@/components/ui/MarkdownEditor';
import { useToast } from '@/components/ui/Toast';
import { useLeaveGuard } from '@/hooks/useLeaveGuard';
import { errorMessage, isUnavailable } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { WorkspaceProject } from '@/lib/projects';
import { useWorkspace } from '@/state/workspace';

/**
 * Per-project instructions: a Markdown field saved, when the user says so,
 * with `useWorkspace().updateProject(project.id, { instructions })` — which
 * works for API projects and for the ones kept in this browser alike.
 */
export function ProjectInstructions({ project }: { project: WorkspaceProject }) {
  // Keyed, so another project never inherits this one's unsaved draft.
  return <Instructions key={project.id} project={project} />;
}

function Instructions({ project }: { project: WorkspaceProject }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const { updateProject } = useWorkspace();
  const [saved, setSaved] = useState(project.instructions ?? '');
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const dirty = draft !== saved;

  // Leaving the page with unsaved text asks first.
  const leaveGuard = useLeaveGuard(dirty);

  const save = async () => {
    if (!dirty || saving) return;
    const text = draft;
    setSaving(true);
    try {
      await updateProject(project.id, { instructions: text });
      setSaved(text);
      setJustSaved(true);
    } catch (err) {
      toast(
        isUnavailable(err) ? t('projects.instr.offline') : errorMessage(err, t('projects.instr.saveError')),
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <MarkdownEditor
        value={draft}
        onChange={(value) => {
          setDraft(value);
          setJustSaved(false);
        }}
        label={t('projects.instr.label')}
        placeholder={t('projects.instr.placeholder')}
        emptyPreview={t('projects.instr.emptyPreview')}
        onSave={() => void save()}
        defaultMode="write"
        className="h-72"
        toolbar={
          <>
            <span className="text-xs text-fg-muted" role="status">
              {dirty ? (
                t('common.unsavedChanges')
              ) : justSaved ? (
                <span className="inline-flex items-center gap-1 text-accent-text">
                  <Check className="h-3.5 w-3.5" aria-hidden /> {t('common.saved')}
                </span>
              ) : null}
            </span>
            <Button size="sm" onClick={() => void save()} disabled={!dirty || saving}>
              {saving ? t('common.saving') : t('projects.instr.save')}
            </Button>
          </>
        }
      />
      <p className="mt-2 text-xs text-fg-muted">{t('projects.instr.helper')}</p>

      <ConfirmDialog
        open={leaveGuard.blocked}
        onClose={leaveGuard.stay}
        onConfirm={leaveGuard.proceed}
        title={t('projects.instr.leave.title')}
        confirmLabel={t('projects.instr.leave.confirm')}
        danger
      >
        <p>{t('projects.instr.leave.body')}</p>
      </ConfirmDialog>
    </div>
  );
}
