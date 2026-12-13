import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/lib/i18n';
import { chat } from '@/lib/locales/chat';
import type { PendingAction } from '@/lib/types';
import { AutomationCard } from '../AutomationCard';
import { ConnectCard } from '../ConnectCard';
import { automationProposal, cardKind, cardText, connectRequest, outcomeText } from '../cards';

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getConnections: vi.fn(),
  getAuthorizeUrl: vi.fn(),
  startGitHubDeviceFlow: vi.fn(),
  getGitHubDeviceStatus: vi.fn(),
}));

function action(tool: string, args: Record<string, unknown>, extra: Record<string, unknown> = {}): PendingAction {
  return {
    id: 'a1',
    tool,
    args,
    session_id: 's1',
    origin: 'chat',
    status: 'pending',
    created_at: '2026-12-13T20:00:00+00:00',
    resolved_at: null,
    result: null,
    ...extra,
  } as PendingAction;
}

function render(element: ReactElement): string {
  return renderToStaticMarkup(
    <LanguageProvider>
      <MemoryRouter>{element}</MemoryRouter>
    </LanguageProvider>,
  );
}

const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
const noop = () => {};
const connected = async () => true;

describe('which card an action gets', () => {
  it('goes by the kind the API sends', () => {
    expect(cardKind(action('connect_service', {}, { kind: 'connect' }))).toBe('connect');
    expect(cardKind(action('create_automation', {}, { kind: 'automation' }))).toBe('automation');
    expect(cardKind(action('google_send_email', {}, { kind: 'action' }))).toBe('action');
  });

  it('falls back to the tool name with an API that sends no kind', () => {
    expect(cardKind(action('connect_service', {}))).toBe('connect');
    expect(cardKind(action('create_automation', {}))).toBe('automation');
    expect(cardKind(action('google_send_email', {}))).toBe('action');
    expect(cardKind(action('x', {}, { kind: 'something-new' }))).toBe('action');
  });
});

describe('reading a connect request', () => {
  it('takes the service and how to sign in', () => {
    expect(connectRequest(action('connect_service', { provider: 'microsoft', label: 'Microsoft', sign_in: 'pkce' }))).toEqual({
      provider: 'microsoft',
      label: 'Microsoft',
      signIn: 'pkce',
    });
    expect(connectRequest(action('connect_service', { provider: 'github', label: 'GitHub', sign_in: 'device' }))?.signIn).toBe('device');
  });

  it('refuses a service NOVA does not know and tolerates missing details', () => {
    expect(connectRequest(action('connect_service', { provider: 'dropbox' }))).toBeNull();
    expect(connectRequest(action('connect_service', {}))).toBeNull();
    expect(connectRequest(action('connect_service', { provider: 'google', sign_in: 'magic' }))).toEqual({
      provider: 'google',
      label: 'google',
      signIn: 'pkce',
    });
  });
});

describe('reading an automation proposal', () => {
  it('takes what to do and when', () => {
    expect(
      automationProposal(
        action('create_automation', {
          name: 'Review my invoices',
          prompt: 'review my invoices',
          schedule: { kind: 'weekly', time: '08:00', days: [0] },
          human: 'Every Monday at 08:00',
          timezone: 'Europe/Madrid',
        }),
      ),
    ).toEqual({ name: 'Review my invoices', prompt: 'review my invoices', human: 'Every Monday at 08:00', timezone: 'Europe/Madrid' });
  });

  it('needs something to do, and names it after that when there is no name', () => {
    expect(automationProposal(action('create_automation', { prompt: '  ' }))).toBeNull();
    expect(automationProposal(action('create_automation', { human: 'Daily' }))).toBeNull();
    expect(automationProposal(action('create_automation', { prompt: 'call Ana' }))).toEqual({
      name: 'call Ana',
      prompt: 'call Ana',
      human: '',
      timezone: null,
    });
  });
});

describe('the cards’ strings', () => {
  it('has every key in both languages with the same placeholders', () => {
    expect(Object.keys(chat.es).sort()).toEqual(Object.keys(chat.en).sort());
    const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const key of Object.keys(chat.en)) {
      expect(holes(chat.es[key]), key).toEqual(holes(chat.en[key]));
      expect(key.startsWith('chatcard.'), key).toBe(true);
    }
  });

  it('fills in the service and never returns a raw key for a known string', () => {
    expect(cardText('es', 'chatcard.connect.title', { service: 'Microsoft' })).toBe('Conéctate con Microsoft');
    expect(cardText('en', 'chatcard.connect.title', { service: 'Google' })).toBe('Connect with Google');
    for (const key of Object.keys(chat.en)) expect(cardText('es', key)).not.toBe(key);
  });
});

describe('ConnectCard', () => {
  it('offers to sign in with the service, right in the chat', () => {
    const html = render(
      <ConnectCard request={{ provider: 'microsoft', label: 'Microsoft', signIn: 'pkce' }} onConnected={connected} onDismiss={noop} />,
    );
    expect(html).toContain('Connect with Microsoft');
    expect(html).toContain('Outlook');
    expect(buttons(html)).toEqual(['Sign in with Microsoft', 'Not now']);
    expect(html).toContain('stays on this computer');
  });

  it('uses the code sign-in for GitHub', () => {
    const html = render(
      <ConnectCard request={{ provider: 'github', label: 'GitHub', signIn: 'device' }} onConnected={connected} onDismiss={noop} />,
    );
    expect(buttons(html)).toEqual(['Sign in with GitHub', 'Not now']);
  });

  it('leads to the one-time setup when there is nothing to sign in with', () => {
    const html = render(
      <ConnectCard request={{ provider: 'google', label: 'Google', signIn: 'setup_required' }} onConnected={connected} onDismiss={noop} />,
    );
    expect(html).toContain('one-time setup');
    expect(html).toContain('href="/connections"');
    expect(buttons(html)).toEqual(['I have connected it', 'Not now']);
    expect(html).not.toContain('Sign in with Google');
  });

  it('cannot be answered while another card is', () => {
    const html = render(
      <ConnectCard request={{ provider: 'google', label: 'Google', signIn: 'pkce' }} onConnected={connected} onDismiss={noop} disabled />,
    );
    expect(html.match(/<button[^>]*disabled/g)?.length).toBe(2);
  });
});

describe('AutomationCard', () => {
  const proposal = { name: 'Review my invoices', prompt: 'review my invoices', human: 'Every Monday at 08:00', timezone: 'Europe/Madrid' };

  it('shows what NOVA understood and asks before creating', () => {
    const html = render(<AutomationCard proposal={proposal} onCreate={noop} onCancel={noop} />);
    expect(html).toContain('Create this automation?');
    expect(html).toContain('Nothing is created until you say so');
    expect(html).toContain('review my invoices');
    expect(html).toContain('Every Monday at 08:00');
    expect(html).toContain('Europe/Madrid');
    expect(buttons(html)).toEqual(['Create', 'Cancel']);
  });

  it('says so while it is being created and locks both buttons', () => {
    const html = render(<AutomationCard proposal={proposal} onCreate={noop} onCancel={noop} working />);
    expect(buttons(html)).toEqual(['Creating…', 'Cancel']);
    expect(html.match(/<button[^>]*disabled/g)?.length).toBe(2);
  });

  it('leaves out what it was not told', () => {
    const html = render(
      <AutomationCard proposal={{ name: 'call Ana', prompt: 'call Ana', human: '', timezone: null }} onCreate={noop} onCancel={noop} />,
    );
    expect(html).not.toContain('Time zone');
    expect(html).not.toContain('When');
  });
});

describe('what the chat says about an answered card', () => {
  it('names what was created, in the language of the interface', () => {
    const note = { kind: 'automation', status: 'done', name: 'Revisar las facturas' };
    expect(outcomeText('es', note)).toBe('Automatización creada: Revisar las facturas. Puedes cambiarla en Automatizaciones.');
    expect(outcomeText('en', note)).toContain('Automation created: Revisar las facturas.');
  });

  it('has a sentence for every kind and outcome, and for ones it does not know', () => {
    for (const lang of ['en', 'es'] as const) {
      for (const kind of ['connect', 'automation', 'action', 'something-new']) {
        for (const status of ['done', 'cancelled', 'failed', 'something-else']) {
          const text = outcomeText(lang, { kind, status, name: 'X' });
          expect(text).not.toContain('chatcard.');
          expect(text).not.toContain('{');
        }
      }
    }
  });
});
