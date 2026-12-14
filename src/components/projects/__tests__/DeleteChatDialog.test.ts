import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeleteChatDialog, ForgetOption } from '@/components/layout/DeleteDialogs';
import type { ChatEntry } from '@/state/workspace';
import { find, named, render, resetHooks, settle, textOf } from './hookHarness';

vi.mock('react', async (original) => (await import('./hookHarness')).mockReact(await original<typeof import('react')>()));
vi.mock('@/lib/i18n', () => ({ useI18n: () => ({ lang: 'en', t: (key: string) => key }) }));

const toast = vi.fn();
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ toast }) }));

const deleteChat = vi.fn();
vi.mock('@/state/workspace', () => ({ useWorkspace: () => ({ deleteChat }) }));

const chat = { id: 'chat-1', title: 'Holiday plans' } as ChatEntry;

describe('DeleteChatDialog', () => {
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  const dialog = () => {
    const tree = render(() => DeleteChatDialog({ chat, onClose, onDeleted }));
    return {
      tree,
      props: tree.props as { onConfirm: () => Promise<void>; onClose: () => void; confirmLabel: string },
      option: find(tree, (el) => el.type === ForgetOption).props as {
        checked: boolean;
        onChange: (checked: boolean) => void;
        label: string;
        hint: string;
      },
    };
  };

  beforeEach(() => {
    resetHooks();
    vi.clearAllMocks();
    deleteChat.mockResolvedValue(true);
  });

  it('asks whether to forget, with keeping as the default and both outcomes explained', () => {
    const { tree, option, props } = dialog();

    expect(option.checked).toBe(false);
    expect(option.label).toBe('projects.chatDelete.forget');
    expect(option.hint).toBe('projects.chatDelete.forgetHint');
    expect(textOf(tree.props.children)).toContain('projects.chatDelete.keepHint');
    expect(props.confirmLabel).toBe('projects.chatDelete.confirmKeep');
  });

  it('keeps what NOVA learnt unless the box is ticked', async () => {
    await dialog().props.onConfirm();

    expect(deleteChat).toHaveBeenCalledWith('chat-1', false);
    expect(onDeleted).toHaveBeenCalledWith(chat);
    expect(onClose).toHaveBeenCalled();
  });

  it('passes the choice to forget, and says so on the button', async () => {
    dialog().option.onChange(true);
    const ticked = dialog();
    expect(ticked.option.checked).toBe(true);
    expect(ticked.props.confirmLabel).toBe('projects.chatDelete.confirmForget');

    await ticked.props.onConfirm();

    expect(deleteChat).toHaveBeenCalledWith('chat-1', true);
  });

  it('goes back to keeping the next time it opens', async () => {
    dialog().option.onChange(true);
    dialog().props.onClose();

    expect(dialog().option.checked).toBe(false);
  });

  it('stays open and says so when the chat could not be deleted', async () => {
    deleteChat.mockResolvedValue(false);

    await dialog().props.onConfirm();
    await settle();

    expect(toast).toHaveBeenCalledWith('side.deleteChat.error', 'error');
    expect(onClose).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('has a tick box people can read', () => {
    const tree = ForgetOption({ checked: false, onChange: () => undefined, label: 'Forget', hint: 'Gone for good' });
    expect(named('label')(tree as never)).toBe(true);
    expect(textOf(tree).trim()).toBe('Forget Gone for good');
  });
});
