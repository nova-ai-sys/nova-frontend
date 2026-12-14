import { useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/lib/i18n';
import { errorMessage } from '@/lib/api';
import { PROJECT_COLOURS, projectColour, type WorkspaceProject } from '@/lib/projects';
import { useWorkspace } from '@/state/workspace';
import { cn } from '@/lib/utils';

interface ProjectDialogProps {
  open: boolean;
  onClose: () => void;
  /** The project being edited; leave out to create one. */
  project?: WorkspaceProject | null;
  onSaved?: (project: WorkspaceProject) => void;
}

/** Create a project, or change the name and colour of one. */
export function ProjectDialog({ open, onClose, project, onSaved }: ProjectDialogProps) {
  const { t } = useI18n();
  return (
    <Modal open={open} onClose={onClose} title={project ? t('proj.edit') : t('proj.new')} maxWidthClassName="max-w-md">
      {/* Keyed so the form starts from the project it was opened for. */}
      <ProjectForm key={project?.id ?? 'new'} project={project ?? null} onClose={onClose} onSaved={onSaved} />
    </Modal>
  );
}

function ProjectForm({ project, onClose, onSaved }: Pick<ProjectDialogProps, 'onClose' | 'onSaved'> & { project: WorkspaceProject | null }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const { createProject, updateProject } = useWorkspace();
  const [name, setName] = useState(project?.name ?? '');
  const [colour, setColour] = useState<string>(project?.color ?? PROJECT_COLOURS[0]);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const saved = project
        ? await updateProject(project.id, { name: trimmed, color: colour })
        : await createProject({ name: trimmed, color: colour });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      toast(errorMessage(err, t(project ? 'proj.saveError' : 'proj.createError')), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label={t('proj.name')}>
        {(ids) => (
          <Input
            {...ids}
            data-autofocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('proj.namePlaceholder')}
            maxLength={80}
            autoComplete="off"
          />
        )}
      </Field>

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-fg">{t('proj.colour')}</legend>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('proj.colour')}>
          {PROJECT_COLOURS.map((key) => {
            const selected = colour === key;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={t(`proj.colour.${key}`)}
                title={t(`proj.colour.${key}`)}
                onClick={() => setColour(key)}
                className={cn(
                  'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 transition-transform hover:scale-105',
                  selected ? 'border-fg' : 'border-transparent',
                )}
              >
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-full text-surface"
                  style={{ backgroundColor: projectColour(key) }}
                >
                  {selected && <Check className="h-3.5 w-3.5" aria-hidden />}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={!name.trim() || busy}>
          {project ? t('common.save') : t('common.create')}
        </Button>
      </div>
    </form>
  );
}
