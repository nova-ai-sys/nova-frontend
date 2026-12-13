import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LanguageProvider } from '@/lib/i18n';
import { ConfirmDialog } from '../ConfirmDialog';
import { Modal } from '../Modal';

const render = (open: boolean) =>
  renderToStaticMarkup(
    <LanguageProvider>
      <Modal open={open} onClose={() => {}} title="Title">
        Body
      </Modal>
      <ConfirmDialog open={open} onClose={() => {}} onConfirm={() => {}} title="Sure?" confirmLabel="Yes" />
    </LanguageProvider>,
  );

describe('Modal', () => {
  it('renders nothing while closed', () => {
    expect(render(false)).toBe('');
  });

  it('can be mounted where there is no document, open or not', () => {
    expect(typeof document).toBe('undefined');
    expect(render(true)).toBe('');
  });
});
