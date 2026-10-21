import { expect, test, type Page } from '@playwright/test';

// Real App, AuthProvider, authSessionService and VerifyEmail; only Firebase's
// transport and unrelated feed data are controlled. No live accounts are used.
async function fixture(page: Page, failing = false, profileMissing = false) {
  await page.addInitScript(({ failing, profileMissing }) => {
    const target = window as any;
    target.__authStats = { homeMounts: 0, reloads: 0, tokenRefreshes: 0 };
    target.__pendingChecks = {};
    target.__profileMissing = profileMissing;
    target.__profileReads = 0;
    target.__checkFailure = failing;
    target.__makeAccount = (uid: string) => ({
      uid,
      email: 'member@example.test',
      emailVerified: false,
      reload: async function () {
        target.__authStats.reloads++;
        if (target.__checkFailure) throw new Error('fixture network failure');
        this.emailVerified = await new Promise((resolve) => {
          target.__pendingChecks[uid] = resolve;
        });
      },
      getIdToken: async () => {
        target.__authStats.tokenRefreshes++;
        void target.__emitAuth(target.__auth.currentUser);
        return 'fixture-token';
      },
      getIdTokenResult: async function () {
        return { claims: { email_verified: this.emailVerified } };
      },
    });
    target.__auth = {
      currentUser: target.__makeAccount('member'),
      authStateReady: async () => {},
    };
    localStorage.setItem(
      'cachedUser',
      JSON.stringify({
        id: 'member',
        username: 'member',
        requiresEmailVerification: true,
        emailVerified: true,
      }),
    );
    target.__finishCheck = (uid: string, verified: boolean) => target.__pendingChecks[uid](verified);
    Object.defineProperty(navigator, 'standalone', {
      configurable: true,
      value: true,
    });
  }, { failing, profileMissing });
  await page.route('https://**/*', (route) => route.abort());
  await page.route('**/src/firebase.ts*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
        export const auth=window.__auth; export const db={}; export const firebaseApp={}; export const authPersistenceReady=Promise.resolve();
    `,
    }),
  );
  await page.route(/\/firebase_auth\.js(?:\?|$)/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
        export function onIdTokenChanged(auth,callback){window.__emitAuth=callback;queueMicrotask(()=>callback(auth.currentUser));return ()=>{};}
        export async function sendEmailVerification(){}
        export async function deleteUser(){}
        export async function reauthenticateWithCredential(){}
        export const EmailAuthProvider={credential:()=>({})};
    `,
    }),
  );
  await page.route(/\/firebase_firestore\.js(?:\?|$)/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
        export const doc=(_db,...parts)=>parts;
        export async function getDoc(parts){window.__profileReads++;if(window.__profileMissing){await new Promise(resolve=>setTimeout(resolve,30));return {exists:()=>false,metadata:{fromCache:false}};}return {exists:()=>true,metadata:{fromCache:false},data:()=>({username:parts[1],displayName:'Film fan',isProfileSetup:true,requiresEmailVerification:true})};}
        export const onSnapshot=()=>()=>{};
        export const collection=(...parts)=>parts;
        export const query=collection,where=collection,limit=collection,documentId=()=> '__name__';
        export const getDocFromServer=getDoc;
        export const getDocs=async()=>({docs:[],empty:true});
        export const setDoc=async()=>{},updateDoc=setDoc,deleteDoc=setDoc,serverTimestamp=()=>0;
        export const writeBatch=()=>({delete:()=>{},set:()=>{},update:()=>{},commit:async()=>{}});
    `,
    }),
  );
  await page.route('**/mockDb.ts*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
        export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';
        export const mockDb=new Proxy({getMe:async()=>window.__profileMissing ? (await import('/services/authSessionService.ts')).authSessionService.getCurrentUser() : null},{get:(target,name)=>name in target?target[name]:String(name).startsWith('subscribe')?()=>()=>{}:async()=>[]});
    `,
    }),
  );
  await page.route('**/pages/Home.tsx*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
        import React from '/node_modules/.vite/deps/react.js';
        export default function Home(){React.useEffect(()=>{window.__authStats.homeMounts++;},[]);return 'Resolved Home feed';}
    `,
    }),
  );
}
async function pending(page: Page, uid = 'member') {
  await expect.poll(() => page.evaluate((uid) => Boolean((window as any).__pendingChecks[uid]), uid)).toBe(true);
}
async function finish(page: Page, verified: boolean, uid = 'member') {
  await page.evaluate(({ uid, verified }) => (window as any).__finishCheck(uid, verified), { uid, verified });
}

test('persisted verification is refreshed before the first feed mount, without late verify redirects', async ({
  page,
}) => {
  await fixture(page);
  await page.goto('/home');
  await pending(page);
  await expect(page.getByText('Checking your session')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__authStats.homeMounts)).toBe(0);
  await finish(page, true);
  await expect(page.getByText('Resolved Home feed')).toBeVisible();
  await expect(page).toHaveURL(/\/home$/);
  expect(
    await page.evaluate(() =>
      (window as any).__filmeeAuthDiagnostics
        .read()
        .events.filter((e: any) => e.detail.destination === '/verify-email'),
    ),
  ).toEqual([]);
  expect(await page.evaluate(() => (window as any).__authStats.tokenRefreshes)).toBe(1);
  const settledMounts = await page.evaluate(() => (window as any).__authStats.homeMounts);
  expect(settledMounts).toBeGreaterThan(0);
  await page.evaluate(async () => {
    await (window as any).__emitAuth((window as any).__auth.currentUser);
  });
  await expect(page.getByText('Checking your session')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__authStats.homeMounts)).toBe(settledMounts);
});

test('unverified accounts reach verification without ever mounting the feed', async ({ page }) => {
  await fixture(page);
  await page.goto('/home');
  await pending(page);
  await finish(page, false);
  await expect(page.getByRole('heading', { name: 'Verify your email.' })).toBeVisible();
  await expect(page).toHaveURL(/\/verify-email$/);
  expect(await page.evaluate(() => (window as any).__authStats.homeMounts)).toBe(0);
});

test('a returning verified account on the verification URL waits then returns to Home', async ({ page }) => {
  await fixture(page);
  await page.goto('/verify-email');
  await pending(page);
  await expect(page.getByRole('heading', { name: 'Verify your email.' })).toHaveCount(0);
  await finish(page, true);
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByText('Resolved Home feed')).toBeVisible();
});

test('account switching clears the feed and ignores an earlier account’s unfinished check', async ({ page }) => {
  await fixture(page);
  await page.goto('/home');
  await pending(page);
  await page.evaluate(() => {
    const target = window as any;
    target.__auth.currentUser = target.__makeAccount('new');
    void target.__emitAuth(target.__auth.currentUser);
  });
  await pending(page, 'new');
  await finish(page, true, 'member');
  await expect(page.getByText('Checking your session')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__authStats.homeMounts)).toBe(0);
  await finish(page, false, 'new');
  await expect(page.getByRole('heading', { name: 'Verify your email.' })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cachedUser')!).id)).toBe('new');
});

test('failed verification checks offer retry without inventing an unverified result', async ({ page }) => {
  await fixture(page, true);
  await page.goto('/home');
  await expect(page.getByRole('heading', { name: 'We couldn’t check your session.' })).toBeVisible();
  // The existing cold installed /home migration runs before React and
  // preserves the public root until a member session is resolved.
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Verify your email.' })).toHaveCount(0);
  await page.evaluate(() => {
    (window as any).__checkFailure = false;
  });
  await page.getByRole('button', { name: 'Try again' }).click();
  await pending(page);
  await finish(page, true);
  await expect(page.getByText('Resolved Home feed')).toBeVisible();
});

for (const route of ['login', 'signup']) {
  test(`Back from ${route} with a Firebase identity but no profile keeps landing stable`, async ({ page }) => {
    await fixture(page, false, true);
    await page.goto(`/${route}`);
    await expect(page.getByRole('button', { name: 'Back to landing page' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to landing page' }).click();
    await expect(page).toHaveURL(/\/$/);
    const create = page.getByRole('button', { name: 'Create account', exact: true });
    await expect(create).toBeEnabled();
    const reads = await page.evaluate(() => (window as any).__profileReads);
    await expect(page.getByText('Checking your session')).toHaveCount(0);
    await create.click();
    await expect(page).toHaveURL(/\/signup$/);
    expect(await page.evaluate(() => (window as any).__profileReads)).toBe(reads);
  });
}
