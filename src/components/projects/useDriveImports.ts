import { useCallback, useEffect, useRef, useState } from 'react';
import { IMPORT_EVENT } from '@/hooks/useLiveEvents';
import { cancelDriveImport, listDriveImports, listLinkedFolders, syncLinkedFolders, unlinkFolder } from '@/lib/api';
import type { DriveImport, LinkedFolder } from '@/lib/types';
import { changedDocuments, isRunning, mergeImport } from './driveState';

/** How often a running import is asked about when the event stream says nothing. */
export const POLL_MS = 2000;

/**
 * The project's Drive imports and linked folders: follows the running ones
 * live (the event stream, and a slow poll in case the stream is down), and
 * calls `onChanged` when one that brought documents ends.
 */
export function useDriveImports(projectId: string, onChanged: () => void) {
  const [jobs, setJobs] = useState<DriveImport[]>([]);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [linked, setLinked] = useState<LinkedFolder[]>([]);
  const onChangedRef = useRef(onChanged);
  useEffect(() => {
    onChangedRef.current = onChanged;
  }, [onChanged]);

  const refreshLinked = useCallback(() => {
    listLinkedFolders(projectId)
      .then(setLinked)
      .catch(() => undefined);
  }, [projectId]);

  // Read and written outside React's updaters, so an import that ends is noticed once.
  const jobsRef = useRef<DriveImport[]>([]);
  const update = useCallback(
    (job: DriveImport) => {
      if (job.project_id !== projectId) return;
      const before = jobsRef.current.find((j) => j.id === job.id);
      const next = mergeImport(jobsRef.current, job);
      jobsRef.current = next;
      setJobs(next);
      const after = next.find((j) => j.id === job.id);
      // It has just ended: fetch what it brought.
      if (before && isRunning(before) && after && !isRunning(after)) {
        if (changedDocuments(after)) onChangedRef.current();
        refreshLinked();
      }
    },
    [projectId, refreshLinked],
  );

  useEffect(() => {
    let cancelled = false;
    listDriveImports(projectId)
      .then((found) => {
        if (cancelled) return;
        jobsRef.current = found;
        setJobs(found);
      })
      .catch(() => undefined);
    refreshLinked();
    return () => {
      cancelled = true;
    };
  }, [projectId, refreshLinked]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onEvent = (e: Event) => update((e as CustomEvent<DriveImport>).detail);
    window.addEventListener(IMPORT_EVENT, onEvent);
    return () => window.removeEventListener(IMPORT_EVENT, onEvent);
  }, [update]);

  const running = jobs.some(isRunning);
  useEffect(() => {
    if (!running || typeof window === 'undefined') return;
    const timer = window.setInterval(() => {
      listDriveImports(projectId)
        .then((found) => found.forEach(update))
        .catch(() => undefined);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [running, projectId, update]);

  return {
    jobs: jobs.filter((job) => !dismissed.has(job.id)),
    linked,
    add: update,
    cancel: (job: DriveImport) => cancelDriveImport(projectId, job.id).then(update),
    dismiss: (job: DriveImport) => setDismissed((prev) => new Set(prev).add(job.id)),
    syncAgain: (folder?: LinkedFolder) => syncLinkedFolders(projectId, folder ? [folder.id] : undefined).then(update),
    unlink: (folder: LinkedFolder) =>
      unlinkFolder(projectId, folder.id).then(() => setLinked((prev) => prev.filter((f) => f.id !== folder.id))),
  };
}
