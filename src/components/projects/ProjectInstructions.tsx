import { Card } from '@/components/layout/Page';
import { Placeholder } from '@/components/ui/Placeholder';
import type { WorkspaceProject } from '@/lib/projects';

/**
 * Per-project instructions — to be built: a Markdown field saved with
 * `useWorkspace().updateProject(project.id, { instructions })`, which works
 * for API projects and for the ones kept in this browser alike.
 */
export function ProjectInstructions({ project }: { project: WorkspaceProject }) {
  void project;
  return (
    <Card>
      <Placeholder className="py-8" />
    </Card>
  );
}
