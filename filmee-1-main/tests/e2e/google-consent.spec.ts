import { expect, test, type Page } from '@playwright/test';

// Real auth pages, Google services and session publication; only Google consent,
// Firebase transports and unrelated feed data are controlled. No live accounts.
async function fixture(page: Page, passwordAccount = false, missingEmail = false, handoffRace = false, stallInitialProfile = false) {
  await page.addInitScript(({ passwordAccount, handoffRace, stallInitialProfile }) => {
    const target = window as any;
    target.__googleAuthStats = { prompts: [], signIns: 0, writes: 0, setups: 0, deletions: 0, cleanup: 0, userinfo: 0 };
    target.__passwordAccount = passwordAccount;
    target.__accountGeneration = Number(sessionStorage.getItem('fixture-generation') || 0);
    target.__makeAccount = () => ({ uid: target.__profile?.id || (target.__accountGeneration ? 'google-member-2' : 'google-member'), email: 'filmfan@example.test', emailVerified: true,
      displayName: 'Film Fan', photoURL: null, providerData: [{ providerId: 'google.com' }],
      getIdToken: async () => 'fresh-token', getIdTokenResult: async () => ({ claims: { email_verified: true } }) });
    target.__profile = JSON.parse(sessionStorage.getItem('fixture-profile') || 'null') || undefined;
    target.__auth = { currentUser: target.__profile ? target.__makeAccount() : null, authStateReady: async () => {} };
    target.__handoffRace = handoffRace;
    target.__sessionStates = []; target.__stallInitialProfile = stallInitialProfile; target.__stalledProfileReads = [];
  }, { passwordAccount, handoffRace, stallInitialProfile });
  await page.route('https://**/*', route => route.abort());
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
    contentType: 'application/javascript', body: `
      window.google = { accounts: { oauth2: {
        initTokenClient(config) {
          window.__googleConfig = config;
          return { requestAccessToken(options) { window.__googleAuthStats.prompts.push(options.prompt); } };
        },
        hasGrantedAnyScope(response, ...scopes) { return scopes.some(scope => (response.scope || '').split(/\\s+/).includes(scope)); }
      } } };
    `,
  }));
  let userinfo = 0;
  await page.route('https://openidconnect.googleapis.com/v1/userinfo', async route => {
    userinfo++;
    await page.evaluate(() => (window as any).__googleAuthStats.userinfo++);
    await route.fulfill({ json: missingEmail && userinfo === 1 ? { sub: 'google-id' } : {
      sub: 'google-id', email: 'filmfan@example.test', email_verified: true,
    } });
  });
  await page.route('**/src/firebase.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
    export const auth = window.__auth, db = {}, firebaseApp = {}, authPersistenceReady = Promise.resolve();
  ` }));
  await page.route(/\/firebase_auth\.js(?:\?|$)/, route => route.fulfill({ contentType: 'application/javascript', body: `
    export function onIdTokenChanged(auth, callback) { window.__emitAuth = callback; queueMicrotask(() => callback(auth.currentUser)); return () => {}; }
    export const GoogleAuthProvider = { credential: (_id, accessToken) => ({ accessToken }) };
    export async function signInWithCredential(auth) {
      window.__googleAuthStats.signIns++;
      const account = window.__makeAccount();
      auth.currentUser = account;
      void window.__emitAuth(account);
      return { user: account };
    }
    export async function signOut(auth) { auth.currentUser = null; void window.__emitAuth(null); }
    export async function sendEmailVerification() {}
    export async function deleteUser() { window.__googleAuthStats.deletions++; window.__accountGeneration++;
      sessionStorage.setItem('fixture-generation', String(window.__accountGeneration)); window.__auth.currentUser = null;
      window.__profile = undefined; sessionStorage.removeItem('fixture-profile'); void window.__emitAuth(null); }
    export async function reauthenticateWithCredential() {
      if (window.__wrongGoogleAccount) throw { code: 'auth/user-mismatch' };
    }
    export const EmailAuthProvider = { credential: () => ({}) };
  ` }));
  await page.route(/\/firebase_firestore\.js(?:\?|$)/, route => route.fulfill({ contentType: 'application/javascript', body: `
    export const doc = (_db, ...parts) => parts;
    const snapshot = value => ({ exists: () => value !== undefined, data: () => value, metadata: { fromCache: false } });
    export const getDoc = async parts => {
      if (window.__stallInitialProfile && parts[0] === 'users' && !window.__profile) {
        await new Promise(resolve => window.__stalledProfileReads.push(resolve));
        return snapshot(undefined);
      }
      if (window.__handoffRaceStarted && parts[0] === 'users') await new Promise(resolve => setTimeout(resolve, 75));
      return snapshot(parts[0] === 'users' ? window.__profile : undefined);
    };
    export const getDocFromServer = getDoc;
    export const onSnapshot = () => () => {};
    export const collection = (...parts) => parts, query = collection, where = collection, limit = collection, documentId = () => '__name__';
    export const getDocs = async () => window.__passwordAccount
      ? { empty: false, docs: [snapshot({ username: 'legacy-member' })] } : { empty: true, docs: [] };
    export const runTransaction = async (_db, callback) => callback({ get: async parts => snapshot(parts[0] === 'users' ? window.__profile : undefined), set(_reference, profile) {
      window.__googleAuthStats.writes++; window.__profile = profile;
      sessionStorage.setItem('fixture-profile', JSON.stringify(profile));
    }, update(_reference, fields) {
      if (window.__failProfileSave) { window.__failProfileSave = false; throw new Error('Controlled save failure'); }
      window.__googleAuthStats.setups++; window.__profile = { ...window.__profile, ...fields };
      sessionStorage.setItem('fixture-profile', JSON.stringify(window.__profile));
    } });
    export const setDoc = async () => {}, updateDoc = setDoc, deleteDoc = setDoc, serverTimestamp = () => 0;
    export const writeBatch = () => ({ delete: () => {}, set: () => {}, update: () => {}, commit: async () => {} });
  ` }));
  await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
    import { signInWithGoogle } from '/services/googleAuthService.ts';
    import { completeGoogleProfile } from '/services/googleProfileService.ts';
    import { deleteOwnAccount } from '/services/accountDeletionService.ts';
    import { authSessionService } from '/services/authSessionService.ts';
    if (window.__handoffRace) authSessionService.subscribe((user, state) => {
      window.__sessionStates.push({ id: user?.id, loading: state.loading });
      if (user && !window.__handoffRaceStarted) {
        window.__handoffRaceStarted = true;
        void authSessionService.getCurrentUser();
      }
    });
    export const DEFAULT_AVATAR = '/filmee-mark.svg', TMDB_IMAGE_BASE = '', TMDB_BACKDROP_BASE = '';
    export const mockDb = new Proxy({ getMe: async () => null, loginWithGoogle: signInWithGoogle, completeGoogleProfile, isUsernameTaken: async () => false, deleteAccount: deleteOwnAccount },
      { get: (target, name) => name in target ? target[name] : String(name).startsWith('subscribe') ? () => () => {} : async () => [] });
  ` }));
  await page.route('**/services/sparkAccountDeletion.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
    export async function cleanupOwnedAccount(_db, _uid, assertCurrent) { assertCurrent(); window.__googleAuthStats.cleanup++; }
  ` }));
  await page.route('**/services/predictService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
    export async function deletePredictAccountData() {}
  ` }));
  await page.route('**/pages/Home.tsx*', route => route.fulfill({ contentType: 'application/javascript', body: `
    import React from '/node_modules/.vite/deps/react.js';
    export default function Home() { return React.createElement('h1', null, 'Signed-in Google home'); }
  ` }));
}

async function respond(page: Page, scope: string) {
  await page.evaluate(scope => (window as any).__googleConfig.callback({ access_token: 'controlled-token', scope }), scope);
}
async function finishProfile(page: Page) {
  await expect(page.getByRole('heading', { name: 'Make your profile yours.' })).toBeVisible();
  await expect(page.getByLabel('Username', { exact: true })).not.toHaveValue('');
  await page.getByLabel('Profile name', { exact: true }).fill('My Filmee Name');
  await page.getByLabel('Username', { exact: true }).fill('my_filmee_name');
  await page.getByRole('button', { name: 'Continue to Filmee', exact: true }).click();
}
const fullScope = 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile';

for (const screen of ['signup', 'login']) {
  test(`${screen} completes the session handoff when another profile lookup overlaps`, async ({ page }) => {
    await fixture(page, false, false, true);
    await page.goto(`/${screen}`);
    await page.waitForFunction(() => Boolean((window as any).google));
    await page.getByRole('button', { name: 'Continue with Google', exact: true }).click();
    await respond(page, fullScope);
    await finishProfile(page);
    await expect(page.getByRole('heading', { name: 'Signed-in Google home' })).toBeVisible();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByText('Checking your session')).toHaveCount(0);
    const states = await page.evaluate(() => (window as any).__sessionStates);
    const ready = states.findIndex((state: any) => state.id === 'google-member' && !state.loading);
    expect(ready).toBeGreaterThanOrEqual(0);
    expect(states.slice(ready).every((state: any) => state.id === 'google-member' && !state.loading)).toBe(true);
    expect(await page.evaluate(() => (window as any).__googleAuthStats)).toMatchObject({ signIns: 1, writes: 1 });
  });

  test(`${screen} recovers from missing email permission and finishes Google account setup`, async ({ page }) => {
    await fixture(page);
    await page.goto(`/${screen}`);
    await page.waitForFunction(() => Boolean((window as any).google));
    const google = page.getByRole('button', { name: 'Continue with Google', exact: true });
    await google.click();
    await respond(page, 'openid profile');
    await expect(page.getByRole('alert')).toContainText('again to review permissions');
    expect(await page.evaluate(() => (window as any).__googleAuthStats)).toMatchObject({ userinfo: 0, signIns: 0, writes: 0 });
    await google.click();
    expect(await page.evaluate(() => (window as any).__googleAuthStats.prompts)).toEqual(['select_account', 'consent select_account']);
    await respond(page, fullScope);
    await finishProfile(page);
    await expect(page.getByRole('heading', { name: 'Signed-in Google home' })).toBeVisible();
    await expect(page).toHaveURL(/\/home$/);
    expect(await page.evaluate(() => (window as any).__googleAuthStats)).toMatchObject({ signIns: 1, writes: 1 });
    expect(await page.evaluate(() => (window as any).__profile.signupProvider)).toBe('google');
  });
}

test('missing userinfo email also reopens consent before completing signup', async ({ page }) => {
  await fixture(page, false, true);
  await page.goto('/signup');
  await page.waitForFunction(() => Boolean((window as any).google));
  const google = page.getByRole('button', { name: 'Continue with Google', exact: true });
  await google.click();
  await respond(page, fullScope);
  await expect(page.getByRole('alert')).toContainText('again to review permissions');
  expect(await page.evaluate(() => (window as any).__googleAuthStats.signIns)).toBe(0);
  await google.click();
  expect(await page.evaluate(() => (window as any).__googleAuthStats.prompts)).toEqual(['select_account', 'consent select_account']);
  await respond(page, fullScope);
  await finishProfile(page);
  await expect(page).toHaveURL(/\/home$/);
});

test('consent recovery preserves password-account login without Firebase linking', async ({ page }) => {
  await fixture(page, true);
  await page.goto('/signup');
  await page.waitForFunction(() => Boolean((window as any).google));
  const google = page.getByRole('button', { name: 'Continue with Google', exact: true });
  await google.click();
  await respond(page, 'openid profile');
  await expect(page.getByRole('alert')).toContainText('again to review permissions');
  await google.click();
  await respond(page, fullScope);
  await expect(page.getByRole('alert')).toContainText('username or email and password');
  expect(await page.evaluate(() => (window as any).__googleAuthStats)).toMatchObject({ signIns: 0, writes: 0 });
  await expect(page).toHaveURL(/\/signup$/);
});

test('profile setup survives reload, retries a failed save, then skips setup on later visits', async ({ page }, testInfo) => {
  await fixture(page); await page.goto('/signup');
  await page.getByRole('button', { name: 'Continue with Google', exact: true }).click(); await respond(page, fullScope);
  await expect(page).toHaveURL(/\/complete-profile$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Make your profile yours.' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('google-profile-setup.png'), fullPage: true });
  await page.evaluate(() => { (window as any).__failProfileSave = true; });
  await finishProfile(page);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByLabel('Profile name')).toHaveValue('My Filmee Name');
  await expect(page.getByLabel('Username', { exact: true })).toHaveValue('my_filmee_name');
  await page.getByRole('button', { name: 'Continue to Filmee', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  expect(await page.evaluate(() => (window as any).__profile)).toMatchObject({ displayName: 'My Filmee Name', username: 'my_filmee_name', googleProfileSetupCompleted: true });
  await page.goto('/complete-profile'); await expect(page).toHaveURL(/\/home$/);
  expect(await page.evaluate(() => (window as any).__googleAuthStats.setups)).toBe(0);
});

test('Google account deletion rejects a different account, then confirms without a password', async ({ page }) => {
  await fixture(page); await page.goto('/signup');
  await page.getByRole('button', { name: 'Continue with Google', exact: true }).click(); await respond(page, fullScope);
  await expect(page).toHaveURL(/\/complete-profile$/);
  await page.getByRole('button', { name: 'Delete account', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Delete account confirmation' }).locator('input[type=password]')).toHaveCount(0);
  await page.evaluate(() => { (window as any).__wrongGoogleAccount = true; });
  await page.getByRole('button', { name: 'Confirm with Google', exact: true }).click(); await respond(page, fullScope);
  await expect(page.getByRole('alert')).toContainText('same Google account');
  expect(await page.evaluate(() => (window as any).__googleAuthStats)).toMatchObject({ cleanup: 0, deletions: 0 });
  await page.evaluate(() => { (window as any).__wrongGoogleAccount = false; });
  await page.getByRole('button', { name: 'Confirm with Google', exact: true }).click(); await respond(page, fullScope);
  await expect(page).toHaveURL('/');
  expect(await page.evaluate(() => (window as any).__googleAuthStats)).toMatchObject({ cleanup: 1, deletions: 1 });
});

for (const recreate of [false, true]) {
  test(`${recreate ? 'recreated' : 'first-time'} Google account opens setup without waiting for a stalled session lookup`, async ({ page }) => {
    await fixture(page, false, false, false, true);
    await page.goto('/signup');
    await page.getByRole('button', { name: 'Continue with Google', exact: true }).click();
    const start = Date.now(); await respond(page, fullScope);
    await expect(page.getByRole('heading', { name: 'Make your profile yours.' })).toBeVisible({ timeout: 5000 });
    expect(Date.now() - start).toBeLessThan(5000);
    expect(await page.evaluate(() => (window as any).__stalledProfileReads.length)).toBeGreaterThan(0);
    await page.evaluate(() => { for (const finish of (window as any).__stalledProfileReads.splice(0)) finish(); });
    await expect(page.getByRole('heading', { name: 'Make your profile yours.' })).toBeVisible();
    if (recreate) {
      await page.getByRole('button', { name: 'Delete account', exact: true }).click();
      await page.getByRole('button', { name: 'Confirm with Google', exact: true }).click(); await respond(page, fullScope);
      await expect(page).toHaveURL('/');
      await page.goto('/signup'); await page.getByRole('button', { name: 'Continue with Google', exact: true }).click();
      const again = Date.now(); await respond(page, fullScope);
      await expect(page.getByRole('heading', { name: 'Make your profile yours.' })).toBeVisible({ timeout: 5000 });
      expect(Date.now() - again).toBeLessThan(5000);
      expect(await page.evaluate(() => (window as any).__profile.id)).toBe('google-member-2');
      await expect(page.getByRole('alert')).toHaveCount(0);
    }
  });
}
