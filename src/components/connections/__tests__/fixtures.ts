import type { ConnectionStatus } from '@/lib/types';

/** A provider as `GET /connections` lists it; override what the test is about. */
export function connection(overrides: Partial<ConnectionStatus> = {}): ConnectionStatus {
  return {
    provider: 'google',
    label: 'Google',
    description: 'Gmail, Calendar, Drive, Sheets and Docs',
    configured: true,
    credentials_source: null,
    connected: false,
    account_email: null,
    account_name: null,
    scopes: [],
    required_scopes: ['openid', 'email', 'Mail.Read'],
    expires_at: null,
    redirect_uri: 'http://localhost:8000/api/v1/connections/google/callback',
    console_url: 'https://console.cloud.google.com',
    supports_auto_setup: false,
    sign_in: 'pkce',
    ...overrides,
  };
}
