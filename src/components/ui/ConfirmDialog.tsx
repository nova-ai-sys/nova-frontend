import type { ReactNode } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
import { useI18n } from '@/lib/i18n';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  /** A destructive confirmation gets the red button. */
  danger?: boolean;
  busy?: boolean;
}

/** "Are you sure?" — Cancel takes the initial focus, so Enter never destroys anything by reflex. */
export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel, danger, busy }: ConfirmDialogProps) {
  const { t } = useI18n();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      maxWidthClassName="max-w-md"
      zIndexClassName="z-[60]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} data-autofocus>
            {t('common.cancel')}
          </Button>
          <Button variant={danger ? 'danger-solid' : 'primary'} onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children && <div className="space-y-3 text-sm text-fg-muted">{children}</div>}
    </Modal>
  );
}
