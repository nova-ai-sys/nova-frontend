import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/lib/i18n';
import { ToastProvider } from '@/components/ui/Toast';
import { DeviceCodePanel } from '../DeviceCodePanel';
import { ProviderCard } from '../ProviderCard';
import { ProviderSetup } from '../ProviderSetup';
import { connection } from './fixtures';

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getConnections: vi.fn(),
  getAuthorizeUrl: vi.fn(),
  disconnectProvider: vi.fn(),
  saveProviderCredentials: vi.fn(),
  clearProviderCredentials: vi.fn(),
  getGitHubManifest: vi.fn(),
  startGitHubDeviceFlow: vi.fn(),
  getGitHubDeviceStatus: vi.fn(),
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

describe('ProviderCard', () => {
  it('offers one sign-in button and says what connecting gives NOVA', () => {
    const html = render(<ProviderCard conn={connection()} onChanged={noop} />);

    expect(buttons(html).filter((label) => label.includes('Sign in with'))).toEqual(['Sign in with Google']);
    expect(html).toContain('Not connected');
    expect(html).toContain('Read and send email with Gmail');
    expect(html).toContain('See and change your Google Calendar');
    expect(html).toContain('Work with your files in Drive, Docs and Sheets');
    expect(html).toContain('own sign-in page in a new window');
    expect(buttons(html)).not.toContain('Disconnect');
  });

  it('shows the account and Disconnect once connected, and no sign-in button', () => {
    const html = render(
      <ProviderCard
        conn={connection({ connected: true, account_email: 'someone@example.com' })}
        onChanged={noop}
      />,
    );

    expect(html).toContain('Connected');
    expect(html).toContain('Signed in as someone@example.com');
    expect(buttons(html)).toContain('Disconnect');
    expect(buttons(html).some((label) => label.includes('Sign in with'))).toBe(false);
  });

  it('starts GitHub with a code rather than a window', () => {
    const html = render(
      <ProviderCard conn={connection({ provider: 'github', label: 'GitHub', sign_in: 'device' })} onChanged={noop} />,
    );

    expect(buttons(html)).toContain('Sign in with GitHub');
    expect(html).toContain('You get a short code to type on GitHub.');
    expect(html).toContain('Read and change your repositories');
    expect(html).toContain('Work with issues and pull requests');
  });

  it('explains when nothing is built in, and points at the advanced path instead of a sign-in button', () => {
    const html = render(
      <ProviderCard
        conn={connection({ provider: 'microsoft', label: 'Microsoft', sign_in: 'setup_required', configured: false })}
        onChanged={noop}
      />,
    );

    expect(html).toContain('has no built-in sign-in for Microsoft');
    expect(buttons(html)).toContain('Set up your own app');
    expect(buttons(html).some((label) => label.includes('Sign in with'))).toBe(false);
  });

  it('keeps the own-app wizard closed behind the Advanced disclosure', () => {
    const html = render(<ProviderCard conn={connection()} onChanged={noop} />);

    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>.*?Advanced: use your own app/);
    expect(html).not.toContain('Client secret');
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

describe('ProviderSetup', () => {
  it('hides the secret as it is typed and shows the redirect address to copy', () => {
    const html = render(<ProviderSetup conn={connection()} onChanged={noop} />);
    const inputs = [...html.matchAll(/<input[^>]*>/g)].map((m) => m[0]);

    expect(inputs).toHaveLength(2);
    expect(inputs.filter((input) => input.includes('type="password"'))).toHaveLength(1);
    expect(html).toContain('http://localhost:8000/api/v1/connections/google/callback');
    // Every control has a visible label tied to it.
    for (const input of inputs) {
      const id = /id="([^"]+)"/.exec(input)?.[1];
      expect(html).toContain(`<label for="${id}"`);
    }
  });

  it('says so when NOVA is already using an app of the user', () => {
    const html = render(<ProviderSetup conn={connection({ credentials_source: 'database' })} onChanged={noop} />);
    expect(html).toContain('NOVA is using your own app for Google');
  });

  it('offers to stop using the app only when its details are saved in NOVA', () => {
    const stop = 'Stop using my own app';
    expect(buttons(render(<ProviderSetup conn={connection({ credentials_source: 'database' })} onChanged={noop} />))).toContain(stop);
    // Details from the .env file cannot be removed from here; the built-in app is not the user's.
    expect(buttons(render(<ProviderSetup conn={connection({ credentials_source: 'environment' })} onChanged={noop} />))).not.toContain(stop);
    expect(buttons(render(<ProviderSetup conn={connection({ credentials_source: 'builtin' })} onChanged={noop} />))).not.toContain(stop);
  });

  it('offers GitHub the automatic registration first, with the manual form closed', () => {
    const html = render(
      <ProviderSetup conn={connection({ provider: 'github', label: 'GitHub', sign_in: 'device' })} onChanged={noop} />,
    );
    expect(buttons(html)).toContain('Create the app on GitHub');
    expect(buttons(html)).toContain('I already have a client ID and secret');
    expect(html).not.toContain('type="password"');
  });
});
