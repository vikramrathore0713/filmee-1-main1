// OAuth client IDs identify a public web application; this is not a secret.
const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '189206881970-022g2vtoasciumctned84kv6vfd3a54b.apps.googleusercontent.com';
const scriptUrl = 'https://accounts.google.com/gsi/client';

interface GoogleIdentity {
  accounts: { oauth2: { initTokenClient: (options: {
    client_id: string;
    scope: string;
    include_granted_scopes: boolean;
    callback: (response: { access_token?: string; error?: string }) => void;
    error_callback: (error: { type: string }) => void;
  }) => { requestAccessToken: (options: { prompt: string }) => void } } };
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

export function requestGoogleAccessToken(): Promise<string> {
  const google = identity();
  if (!google?.accounts?.oauth2) {
    void loadGoogleIdentity().catch(() => {});
    return Promise.reject(failure(loadFailed ? 'google/sdk-unavailable' : 'google/sdk-loading'));
  }
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'openid email profile',
      include_granted_scopes: false,
      callback: response => {
        if (response.access_token && !response.error) resolve(response.access_token);
        else reject(failure(response.error === 'access_denied' ? 'auth/popup-closed-by-user' : 'google/authorization-failed'));
      },
      error_callback: error => reject(failure(error.type === 'popup_closed' ? 'auth/popup-closed-by-user' : error.type === 'popup_failed_to_open' ? 'auth/popup-blocked' : 'google/authorization-failed')),
    });
    client.requestAccessToken({ prompt: 'select_account' });
  });
}
