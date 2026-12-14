import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FolderKanban, Plus } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { ProjectDialog } from '@/components/layout/ProjectDialog';
import { Button } from '@/components/ui/Button';
import { Badge, EmptyState, Notice } from '@/components/ui/Feedback';
import { Spinner } from '@/components/ui/Spinner';
import { useI18n } from '@/lib/i18n';
import { projectColour } from '@/lib/projects';
import { useWorkspace } from '@/state/workspace';

/** Every project, as cards. Route: `/projects`. */
export function ProjectsPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { projects, projectsLoaded, projectsOffline } = useWorkspace();
  const [creating, setCreating] = useState(false);

  const count = (n: number, one: string, many: string) => (n === 1 ? t(one) : t(many, { n }));

  return (
    <Page
      title={t('proj.title')}
      description={t('proj.subtitle')}
      actions={
        <Button onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" aria-hidden /> {t('proj.new')}
        </Button>
      }
    >
      {projectsOffline && (
        <Notice tone="warning" className="mb-5">
          {t('proj.offline')}
        </Notice>
      )}

      {!projectsLoaded ? (
        <div className="flex justify-center py-16">
          <Spinner label={t('common.loading')} />
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-5 w-5" />}
          title={t('proj.empty')}
          action={
            <Button variant="secondary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" aria-hidden /> {t('proj.new')}
            </Button>
          }
        >
          {t('proj.emptyHint')}
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <li key={project.id}>
              <Link
                to={`/projects/${project.id}`}
                className="flex h-full flex-col gap-3 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-line-strong hover:bg-muted"
              >
                <span className="flex items-center gap-2.5">
                  <span
                    aria-hidden
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: projectColour(project.color) }}
                  />
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-fg">{project.name}</span>
                </span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-muted">
                  <span>{count(project.chat_count, 'proj.chatsOne', 'proj.chats')}</span>
                  {!project.local && (
                    <span>{count(project.document_count, 'proj.documentsOne', 'proj.documents')}</span>
                  )}
                  {project.local && <Badge tone="warning">{t('proj.localBadge')}</Badge>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <ProjectDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(project) => navigate(`/projects/${project.id}`)}
      />
    </Page>
  );
}
