import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider, useI18n } from '@/lib/i18n';
import { ToastProvider } from '@/components/ui/Toast';
import { DeviceCodePanel } from '../DeviceCodePanel';
import { ProviderCard, RevokeNotice } from '../ProviderCard';
import { connection } from './fixtures';

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getConnections: vi.fn(),
  getAuthorizeUrl: vi.fn(),
  disconnectProvider: vi.fn(),
  startGitHubDeviceFlow: vi.fn(),
  getGitHubDeviceStatus: vi.fn(),
}));

// The page reads the shared store, which has no server snapshot; hand it a list.
vi.mock('@/hooks/useConnections', () => ({
  useConnections: () => ({ connections: [connection()], ok: true, refresh: async () => ({}) }),
  refreshConnections: async () => ({ connections: [], ok: true }),
}));

/** The markup a card starts out with, in English. */
function render(element: ReactElement): string {
  return renderToStaticMarkup(
    <LanguageProvider>
      <ToastProvider>{element}</ToastProvider>
    </LanguageProvider>,
  );
}

const noop = async () => {};
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));

const GOOGLE_SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/drive',
];

describe('ProviderCard', () => {
  it('offers one sign-in button and says what connecting gives NOVA', () => {
    const html = render(<ProviderCard conn={connection()} onChanged={noop} />);

    expect(buttons(html).filter((label) => label.includes('Sign in with'))).toEqual(['Sign in with Google']);
    expect(html).toContain('Not connected');
    expect(html).toContain('Once you sign in, NOVA can:');
    for (const name of ['Gmail', 'Google Calendar', 'Google Drive']) expect(html).toContain(name);
    expect(html).toContain('Read, search and send your email');
    expect(html).toContain('own sign-in page in a new window');
    // Nothing is "allowed" or "not allowed" before signing in.
    expect(html).not.toContain('Allowed');
    expect(buttons(html)).not.toContain('Disconnect');
  });

  it('shows the account, every service allowed, and the ways out once connected', () => {
    const html = render(
      <ProviderCard
        conn={connection({ connected: true, account_email: 'someone@example.com', scopes: GOOGLE_SCOPES })}
        onChanged={noop}
      />,
    );

    expect(html).toContain('Connected');
    expect(html).toMatch(/Signed in as <span[^>]*>someone@example\.com<\/span>/);
    expect(html).toContain('What NOVA can do');
    expect(html.match(/>Allowed</g)).toHaveLength(3 * 2); // shown, and spoken on a phone
    expect(html).not.toContain('Not allowed');
    expect(html).toContain('aria-label="Disconnect Google"');
    expect(html).toContain('aria-label="Reconnect Google"');
    expect(buttons(html).some((label) => label.includes('Sign in with'))).toBe(false);
    // Already connected when the page opened: no confirmation plays.
    expect(html).not.toContain('data-celebrating');
  });

  it('says which services the account did not allow, and how to fix it', () => {
    const html = render(
      <ProviderCard
        conn={connection({ connected: true, account_email: 'someone@example.com', scopes: GOOGLE_SCOPES.filter((s) => !s.endsWith('/drive')) })}
        onChanged={noop}
      />,
    );
    expect(html.match(/>Not allowed</g)).toHaveLength(1);
    expect(html).toContain('You did not allow Google Drive. To let NOVA use it, reconnect');
  });

  it('starts GitHub with a code rather than a window', () => {
    const html = render(
      <ProviderCard conn={connection({ provider: 'github', label: 'GitHub', sign_in: 'device' })} onChanged={noop} />,
    );

    expect(buttons(html)).toContain('Sign in with GitHub');
    expect(html).toContain('You get a short code to type on GitHub.');
    expect(html).toContain('Repositories');
    expect(html).toContain('Issues and pull requests');
  });

  it('shows a service with no client id as coming soon, calmly and with nothing to press', () => {
    const html = render(
      <ProviderCard
        conn={connection({ provider: 'microsoft', label: 'Microsoft', sign_in: 'setup_required', configured: false })}
        onChanged={noop}
      />,
    );

    expect(html).toContain('Coming soon');
    expect(html).toContain('Signing in to Microsoft from NOVA is on its way.');
    expect(buttons(html)).toEqual([]);
    expect(html).not.toContain('role="alert"');
    expect(html).not.toMatch(/own app|Client secret|Advanced/);
  });

  it('tints the card with the service’s own brand token', () => {
    const html = render(<ProviderCard conn={connection({ provider: 'github', label: 'GitHub', sign_in: 'device' })} onChanged={noop} />);
    expect(html).toContain('--brand:var(--brand-github)');
  });
});

describe('ConnectionsPage', () => {
  it('has a polite live region for the "connected" announcement', async () => {
    const { ConnectionsPage } = await import('../ConnectionsPage');
    const html = render(
      <MemoryRouter>
        <ConnectionsPage />
      </MemoryRouter>,
    );
    expect(html).toMatch(/<p role="status" aria-live="polite" class="sr-only" data-connections-live="true"><\/p>/);
  });
});

describe('DeviceCodePanel', () => {
  const html = render(
    <DeviceCodePanel
      service="GitHub"
      userCode="WDJB-MJHT"
      verificationUri="https://github.com/login/device"
      secondsLeft={125}
      onRestart={() => {}}
      onCancel={() => {}}
    />,
  );

  it('shows the code, a copy button and a link to GitHub', () => {
    expect(html).toContain('WDJB-MJHT');
    expect(buttons(html)).toContain('Copy code');
    expect(html).toMatch(/<a[^>]*href="https:\/\/github\.com\/login\/device"[^>]*target="_blank"[^>]*>Open GitHub/);
  });

  it('shows the time left and the ways out', () => {
    expect(html).toContain('This code works for another 2:05.');
    expect(buttons(html)).toEqual(expect.arrayContaining(['Get a new code', 'Cancel']));
  });
});

describe('translated sentences', () => {
  it('fill in a name everywhere it appears, not just the first time', () => {
    function Note() {
      const { t } = useI18n();
      return <p>{t('connections.disconnect.note', { service: 'Google' })}</p>;
    }
    const html = render(<Note />);
    expect(html).not.toContain('{service}');
    expect(html.match(/Google/g)).toHaveLength(2);
  });
});

describe('RevokeNotice', () => {
  it('says the access is still listed and links the permissions page', () => {
    function Shown() {
      const { t } = useI18n();
      return <RevokeNotice service="Microsoft" url="https://account.live.com/consent/Manage" t={t} />;
    }
    const html = render(<Shown />);
    expect(html).toContain('Microsoft still lists NOVA as allowed');
    expect(html).toMatch(/<a[^>]*href="https:\/\/account\.live\.com\/consent\/Manage"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
    expect(html).toContain('Microsoft permissions');
  });
});
