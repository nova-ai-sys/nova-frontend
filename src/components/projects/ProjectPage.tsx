import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, FolderX, MessageSquare, Pencil, SquarePen, Trash2 } from 'lucide-react';
import { Card, Page, Section } from '@/components/layout/Page';
import { ProjectDialog } from '@/components/layout/ProjectDialog';
import { DeleteProjectDialog } from '@/components/layout/DeleteDialogs';
import { Button } from '@/components/ui/Button';
import { Badge, EmptyState } from '@/components/ui/Feedback';
import { Spinner } from '@/components/ui/Spinner';
import { useI18n } from '@/lib/i18n';
import { projectColour } from '@/lib/projects';
import { useRunningSessions } from '@/hooks/useRunningSessions';
import { useWorkspace } from '@/state/workspace';
import { ProjectDocuments } from './ProjectDocuments';
import { ProjectInstructions } from './ProjectInstructions';

/**
 * One project: its chats, its documents and its instructions.
 *
 * Route: `/projects/:projectId`. The frame, the header actions and the chat
 * list are in place; `ProjectDocuments` and `ProjectInstructions` are the
 * parts still to be built, each in its own file in this folder. Strings for
 * them go in `lib/locales/projects.ts`.
 */
export function ProjectPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { projectId } = useParams<{ projectId: string }>();
  const { projects, projectsLoaded, chats } = useWorkspace();
  const running = useRunningSessions();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const project = projects.find((p) => p.id === projectId);

  if (!project) {
    return (
      <Page title={t('proj.title')}>
        {projectsLoaded ? (
          <EmptyState
            icon={<FolderX className="h-5 w-5" />}
            title={t('proj.notFound')}
            action={
              <Button variant="secondary" onClick={() => navigate('/projects')}>
                {t('proj.backToProjects')}
              </Button>
            }
          />
        ) : (
          <div className="flex justify-center py-16">
            <Spinner label={t('common.loading')} />
          </div>
        )}
      </Page>
    );
  }

  const projectChats = chats.filter((c) => c.projectId === project.id);

  return (
    <Page
      title={project.name}
      eyebrow={
        <Link to="/projects" className="inline-flex items-center gap-1.5 rounded text-sm text-fg-muted hover:text-fg">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> {t('proj.backToProjects')}
        </Link>
      }
      description={
        <span className="flex flex-wrap items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: projectColour(project.color) }} />
          {projectChats.length === 1 ? t('proj.chatsOne') : t('proj.chats', { n: projectChats.length })}
          {project.local && <Badge tone="warning">{t('proj.localBadge')}</Badge>}
        </span>
      }
      actions={
        <>
          <Button variant="ghost" size="icon" onClick={() => setEditing(true)} aria-label={t('proj.edit')} title={t('proj.edit')}>
            <Pencil className="h-4 w-4" aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setDeleting(true)} aria-label={t('common.delete')} title={t('common.delete')}>
            <Trash2 className="h-4 w-4" aria-hidden />
          </Button>
          <Button onClick={() => navigate(`/new-chat?project=${encodeURIComponent(project.id)}`)}>
            <SquarePen className="h-4 w-4" aria-hidden /> {t('proj.newChatIn')}
          </Button>
        </>
      }
    >
      <Section title={t('projects.chats')}>
        {projectChats.length === 0 ? (
          <Card>
            <EmptyState icon={<MessageSquare className="h-5 w-5" />} title={t('projects.noChats')} className="py-8" />
          </Card>
        ) : (
          <Card className="divide-y divide-line overflow-hidden">
            <ul className="divide-y divide-line">
              {projectChats.map((chat) => (
                <li key={chat.id}>
                  <Link to={`/chat/${chat.id}`} className="flex items-center gap-3 px-4 py-3 text-sm text-fg hover:bg-muted">
                    <MessageSquare className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                    {running.includes(chat.id) && (
                      <span role="img" aria-label={t('side.generating')} className="h-2 w-2 animate-pulse rounded-full bg-accent" />
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Section>

      <Section title={t('projects.documents')} description={t('projects.documentsHint')}>
        <ProjectDocuments project={project} />
      </Section>

      <Section title={t('projects.instructions')} description={t('projects.instructionsHint')}>
        <ProjectInstructions project={project} />
      </Section>

      <ProjectDialog open={editing} project={project} onClose={() => setEditing(false)} />
      <DeleteProjectDialog
        project={deleting ? project : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => navigate('/projects')}
      />
    </Page>
  );
}
