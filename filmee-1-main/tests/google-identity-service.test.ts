import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ init: vi.fn(), request: vi.fn(), grantedAnyScope: vi.fn() }));
let identity: typeof import('../services/googleIdentityService');

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  identity = await import('../services/googleIdentityService');
  mocks.init.mockReturnValue({ requestAccessToken: mocks.request });
  mocks.grantedAnyScope.mockImplementation((response, ...scopes) =>
    scopes.some(scope => response.scope?.split(/\s+/).includes(scope)),
  );
});
afterEach(() => {
  delete (window as any).google;
  document.querySelectorAll('script[src="https://accounts.google.com/gsi/client"]').forEach(script => script.remove());
  vi.useRealTimers();
});
const install = () => { (window as any).google = { accounts: { oauth2: { initTokenClient: mocks.init, hasGrantedAnyScope: mocks.grantedAnyScope } } }; };

describe('Google Identity SDK', () => {
  it('loads one script for concurrent callers and resolves after Google is available', async () => {
    const first = identity.loadGoogleIdentity();
    const second = identity.loadGoogleIdentity();
    expect(first).toBe(second);
    const scripts = document.querySelectorAll('script[src="https://accounts.google.com/gsi/client"]');
    expect(scripts).toHaveLength(1);
    install();
    scripts[0].dispatchEvent(new Event('load'));
    await first;
    await identity.loadGoogleIdentity();
    expect(document.querySelectorAll('script[src="https://accounts.google.com/gsi/client"]')).toHaveLength(1);
  });

  it('allows retry when the script fails to load', async () => {
    const first = identity.loadGoogleIdentity();
    const rejected = expect(first).rejects.toMatchObject({ code: 'google/sdk-unavailable' });
    document.querySelector('script[src="https://accounts.google.com/gsi/client"]')!.dispatchEvent(new Event('error'));
    await rejected;
    const retry = identity.loadGoogleIdentity();
    install();
    document.querySelector('script[src="https://accounts.google.com/gsi/client"]')!.dispatchEvent(new Event('load'));
    await retry;
  });

  it('times out a blocked script and permits retry', async () => {
    vi.useFakeTimers();
    const task = identity.loadGoogleIdentity();
    const rejected = expect(task).rejects.toMatchObject({ code: 'google/sdk-unavailable' });
    await vi.advanceTimersByTimeAsync(15_000);
    await rejected;
    expect(document.querySelector('script[src="https://accounts.google.com/gsi/client"]')).toBeNull();
  });

  it('opens account selection synchronously and requests only identity scopes', async () => {
    install();
    const task = identity.requestGoogleAccessToken();
    expect(mocks.request).toHaveBeenCalledWith({ prompt: 'select_account' });
    const config = mocks.init.mock.calls[0][0];
    expect(config).toMatchObject({
      client_id: '189206881970-022g2vtoasciumctned84kv6vfd3a54b.apps.googleusercontent.com',
      scope: 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile', include_granted_scopes: false,
    });
    config.callback({ access_token: 'google-token', scope: 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile' });
    await expect(task).resolves.toBe('google-token');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it.each(['email', 'https://www.googleapis.com/auth/userinfo.email'])(
    'accepts the granted email scope %s without requiring the optional photo/name scope', async scope => {
      install();
      const task = identity.requestGoogleAccessToken();
      mocks.init.mock.calls[0][0].callback({ access_token: 'google-token', scope: `openid ${scope}` });
      await expect(task).resolves.toBe('google-token');
    },
  );

  it.each([undefined, '', 'openid', 'openid profile', 'https://www.googleapis.com/auth/userinfo.email.other'])(
    'rejects a token without email permission (%j)', async scope => {
      install();
      const task = identity.requestGoogleAccessToken();
      mocks.init.mock.calls[0][0].callback({ access_token: 'incomplete-token', scope });
      await expect(task).rejects.toMatchObject({ code: 'google/email-permission-required' });
    },
  );

  it('reopens consent synchronously on a user-driven email permission retry', async () => {
    install();
    const task = identity.requestGoogleAccessToken({ requestEmailConsent: true });
    expect(mocks.request).toHaveBeenCalledWith({ prompt: 'consent select_account' });
    mocks.init.mock.calls[0][0].callback({ access_token: 'google-token', scope: 'openid email' });
    await expect(task).resolves.toBe('google-token');
  });

  it.each([
    ['popup_closed', 'auth/popup-closed-by-user'],
    ['popup_failed_to_open', 'auth/popup-blocked'],
    ['unknown', 'google/authorization-failed'],
  ])('handles %s without leaving the promise pending', async (type, code) => {
    install();
    const task = identity.requestGoogleAccessToken();
    mocks.init.mock.calls[0][0].error_callback({ type });
    await expect(task).rejects.toMatchObject({ code });
  });

  it('treats denied consent as cancellation', async () => {
    install();
    const task = identity.requestGoogleAccessToken();
    mocks.init.mock.calls[0][0].callback({ error: 'access_denied' });
    await expect(task).rejects.toMatchObject({ code: 'auth/popup-closed-by-user' });
  });
});
