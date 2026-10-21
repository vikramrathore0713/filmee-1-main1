import { recordAuthDiagnostic } from '../utils/authDiagnostics';

// OAuth client IDs identify a public web application; this is not a secret.
const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '189206881970-022g2vtoasciumctned84kv6vfd3a54b.apps.googleusercontent.com';
const scriptUrl = 'https://accounts.google.com/gsi/client';
const emailScope = 'https://www.googleapis.com/auth/userinfo.email';

interface TokenResponse {
  access_token?: string;
  error?: string;
  scope?: string;
}

interface GoogleIdentity {
  accounts: { oauth2: { initTokenClient: (options: {
    client_id: string;
    scope: string;
    include_granted_scopes: boolean;
    callback: (response: TokenResponse) => void;
    error_callback: (error: { type: string }) => void;
  }) => { requestAccessToken: (options: { prompt: string }) => void };
  hasGrantedAnyScope: (response: TokenResponse, firstScope: string, ...scopes: string[]) => boolean;
  } };
}

const identity = () => (window as Window & { google?: GoogleIdentity }).google;
const failure = (code: string) => Object.assign(new Error('Google sign-in is unavailable.'), { code });
let loading: Promise<void> | null = null;
let loadFailed = false;

/** Preload only on auth screens, so the popup can open directly from a click. */
export function loadGoogleIdentity(): Promise<void> {
  if (identity()?.accounts?.oauth2) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = scriptUrl;
    script.async = true;
    const timeout = window.setTimeout(() => fail(), 15_000);
    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      reject(failure('google/sdk-unavailable'));
    };
    script.onload = () => {
      window.clearTimeout(timeout);
      if (identity()?.accounts?.oauth2) { loadFailed = false; resolve(); }
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch(error => { loading = null; loadFailed = true; throw error; });
  return loading;
}

export function requestGoogleAccessToken(options: { requestEmailConsent?: boolean } = {}): Promise<string> {
  const google = identity();
  if (!google?.accounts?.oauth2) {
    void loadGoogleIdentity().catch(() => {});
    return Promise.reject(failure(loadFailed ? 'google/sdk-unavailable' : 'google/sdk-loading'));
  }
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: `openid ${emailScope} https://www.googleapis.com/auth/userinfo.profile`,
      include_granted_scopes: false,
      callback: response => {
        if (response.error || !response.access_token) {
          reject(failure(response.error === 'access_denied' ? 'auth/popup-closed-by-user' : 'google/authorization-failed'));
        } else {
          const emailGranted = google.accounts.oauth2.hasGrantedAnyScope(response, emailScope, 'email');
          recordAuthDiagnostic('google_email_scope', { reason: emailGranted ? 'granted' : 'missing' });
          // Google can issue an access token after the email scope was declined.
          // Never send that incomplete credential to Firebase.
          if (!emailGranted) reject(failure('google/email-permission-required'));
          else resolve(response.access_token);
        }
      },
      error_callback: error => reject(failure(error.type === 'popup_closed' ? 'auth/popup-closed-by-user' : error.type === 'popup_failed_to_open' ? 'auth/popup-blocked' : 'google/authorization-failed')),
    });
    client.requestAccessToken({ prompt: options.requestEmailConsent ? 'consent select_account' : 'select_account' });
  });
}
