import { Card } from '@/components/layout/Page';
import { Placeholder } from '@/components/ui/Placeholder';
import type { WorkspaceProject } from '@/lib/projects';

/**
 * The documents of a project — to be built: drag-and-drop upload, adding from
 * Google Drive / OneDrive, status badges and delete.
 *
 * The API client is ready in `lib/api`: `listProjectDocuments`,
 * `uploadProjectDocument`, `addRemoteProjectDocument`, `listRemoteFiles`,
 * `deleteProjectDocument`. A project with `local: true` exists only in this
 * browser (the API was unreachable when it was made) and cannot hold documents.
 */
export function ProjectDocuments({ project }: { project: WorkspaceProject }) {
  void project;
  return (
    <Card>
      <Placeholder className="py-8" />
    </Card>
  );
}
