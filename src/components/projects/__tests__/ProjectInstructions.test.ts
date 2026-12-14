import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import type { WorkspaceProject } from '@/lib/projects';
import { ProjectInstructions } from '../ProjectInstructions';
import { find, named, render, resetHooks, textOf } from './hookHarness';

vi.mock('react', async (original) => (await import('./hookHarness')).mockReact(await original<typeof import('react')>()));
vi.mock('@/lib/i18n', () => ({ useI18n: () => ({ lang: 'en', t: (key: string) => key }) }));

const toast = vi.fn();
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ toast }) }));

const useLeaveGuard = vi.fn((when: boolean) => ({ blocked: false, proceed: vi.fn(), stay: vi.fn(), allow: (move: () => unknown) => move(), when }));
vi.mock('@/hooks/useLeaveGuard', () => ({ useLeaveGuard: (when: boolean) => useLeaveGuard(when) }));

const updateProject = vi.fn();
vi.mock('@/state/workspace', () => ({ useWorkspace: () => ({ updateProject }) }));

const project = { id: 'p1', name: 'Garden', instructions: 'Be brief.' } as WorkspaceProject;

interface EditorProps {
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  label: string;
  toolbar: ReactElement;
}

describe('ProjectInstructions', () => {
  const screen = () => {
    // The outer component only keys the inner one by project.
    const outer = ProjectInstructions({ project }) as ReactElement<{ project: WorkspaceProject }>;
    const Inner = outer.type as (props: { project: WorkspaceProject }) => ReactElement;
    const tree = render(() => Inner(outer.props));
    const editor = find(tree, named('MarkdownEditor')).props as unknown as EditorProps;
    const save = find(editor.toolbar, named('Button')).props as { disabled: boolean; onClick: () => void };
    return { tree, editor, save, status: textOf(editor.toolbar) };
  };

  beforeEach(() => {
    resetHooks();
    vi.clearAllMocks();
    updateProject.mockResolvedValue(project);
  });

  it('shows the saved instructions with a label and the helper text, and nothing to save', () => {
    const { tree, editor, save } = screen();

    expect(outerKey()).toBe('p1');
    expect(editor.value).toBe('Be brief.');
    expect(editor.label).toBe('projects.instr.label');
    expect(textOf(tree)).toContain('projects.instr.helper');
    expect(save.disabled).toBe(true);
  });

  it('saves only when asked', async () => {
    screen().editor.onChange('Be brief. Use metric units.');
    const edited = screen();

    expect(updateProject).not.toHaveBeenCalled();
    expect(edited.status).toContain('common.unsavedChanges');
    expect(edited.save.disabled).toBe(false);

    await edited.save.onClick();
    await Promise.resolve();

    expect(updateProject).toHaveBeenCalledWith('p1', { instructions: 'Be brief. Use metric units.' });
    const after = screen();
    expect(after.save.disabled).toBe(true);
    expect(after.status).toContain('common.saved');
  });

  it('does nothing when there is nothing new to save', () => {
    screen().editor.onSave();
    expect(updateProject).not.toHaveBeenCalled();
  });

  it('keeps the text and says so when saving fails', async () => {
    updateProject.mockRejectedValue(new ApiError(503, 'NOVA API unreachable'));
    screen().editor.onChange('New text');

    screen().editor.onSave();
    await new Promise((resolve) => setTimeout(resolve));

    expect(toast).toHaveBeenCalledWith('projects.instr.offline', 'error');
    const after = screen();
    expect(after.editor.value).toBe('New text');
    expect(after.save.disabled).toBe(false);
  });

  it('guards leaving only while there is unsaved text', () => {
    screen();
    expect(useLeaveGuard).toHaveBeenLastCalledWith(false);
    screen().editor.onChange('Draft');
    screen();
    expect(useLeaveGuard).toHaveBeenLastCalledWith(true);
  });

  it('asks before leaving when the guard holds a move back', () => {
    const proceed = vi.fn();
    const stay = vi.fn();
    useLeaveGuard.mockReturnValue({ blocked: true, proceed, stay, allow: (move) => move(), when: true });
    const dialog = find(screen().tree, named('ConfirmDialog')).props as { open: boolean; onConfirm: () => void; onClose: () => void };
    expect(dialog.open).toBe(true);
    dialog.onConfirm();
    expect(proceed).toHaveBeenCalled();
    dialog.onClose();
    expect(stay).toHaveBeenCalled();
  });
});

function outerKey() {
  return (ProjectInstructions({ project }) as ReactElement).key;
}
