import { expect, test, type Page } from '@playwright/test';

const account = { id: 'verification-member', username: 'filmfan', displayName: 'Film fan', email: 'filmfan@example.test', isProfileSetup: true, profileImageUrl: '/filmee-mark.svg', requiresEmailVerification: true, emailVerified: false };
async function fixture(page: Page, initial: 'guest' | 'pending' | 'legacy' = 'pending') {
    await page.addInitScript(({ account, initial }) => {
        if (!sessionStorage.getItem('fixture-initialized')) {
            sessionStorage.setItem('fixture-initialized', '1');
            sessionStorage.setItem('fixture-user', initial === 'guest' ? 'null' : JSON.stringify(initial === 'legacy' ? { ...account, requiresEmailVerification: false } : account));
        }
        (window as any).__fixtureUser = JSON.parse(sessionStorage.getItem('fixture-user') || 'null');
        (window as any).__fixtureCalls = { register: 0, send: 0, check: 0, delete: 0, home: 0, email: 0 };
    }, { account, initial });
    await page.route('https://**/*', route => route.abort());
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const authSessionService = {
            getCachedUser: () => window.__fixtureUser,
            subscribe: callback => {
                window.__publishFixture = user => { window.__fixtureUser = user; sessionStorage.setItem('fixture-user', JSON.stringify(user)); callback(user); };
                callback(window.__fixtureUser); return () => {};
            },
        };` }));
    await page.route('**/services/emailVerificationService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const verificationEmailIsSending = () => Boolean(window.__sending);
        export const verificationResendSeconds = () => window.__cooldown || 0;
        export const verificationEmailWasSent = () => Boolean(window.__sent);
        export const sendVerificationEmail = async () => {
            window.__fixtureCalls.send++;
            if (window.__sendFails) throw { code: 'auth/network-request-failed' };
            window.__sent = true; window.__cooldown = 60;
        };
        export const checkEmailVerification = async () => {
            window.__fixtureCalls.check++;
            if (!window.__linkVerified) return false;
            window.__publishFixture({ ...window.__fixtureUser, emailVerified: true }); return true;
        };` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg'; export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
        export const mockDb = new Proxy({
            isEmailTaken: async () => { window.__fixtureCalls.email++; return true; }, isUsernameTaken: async () => false,
            register: async details => {
                window.__fixtureCalls.register++;
                const user = { ...${JSON.stringify(account)}, ...details }; window.__publishFixture(user); return user;
            },
            logout: async () => window.__publishFixture(null),
            deleteAccount: async (password, onProgress) => {
                window.__fixtureCalls.delete++;
                if (window.__deleteUnavailable) throw { code: 'auth/network-request-failed' };
                if (password !== 'correct-password') throw { code: 'auth/invalid-credential' };
                if (window.__slowDelete) {
                    onProgress('Removing your lists and connections…');
                    await new Promise(resolve => { window.__finishDelete = resolve; });
                    onProgress('Finishing account deletion…');
                }
                window.__publishFixture(null);
            },
            getMe: async () => window.__fixtureUser,
        }, { get: (target, name) => name in target ? target[name] : String(name).startsWith('subscribe') ? () => () => {} : async () => [] });` }));
    await page.route('**/pages/Home.tsx*', route => route.fulfill({ contentType: 'application/javascript', body: `export default function Home() { window.__fixtureCalls.home++; return 'Verified Home fixture'; }` }));
}

test('new signup opens verification, survives refresh and cannot bypass it with a deep link', async ({ page }) => {
    await fixture(page, 'guest'); await page.goto('/signup');
    await page.getByLabel('Full name').fill('Film fan'); await page.getByLabel('Email address').fill(account.email); await page.getByLabel('Password', { exact: true }).fill('correct-password');
    await page.getByRole('button', { name: 'Continue to profile' }).click(); await page.getByLabel('Username', { exact: true }).fill(account.username);
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await expect(page).toHaveURL(/\/verify-email$/); await expect(page.getByRole('heading', { name: 'Verify your email.' })).toBeVisible();
    expect(await page.evaluate(() => (window as any).__fixtureCalls.register)).toBe(1);
    expect(await page.evaluate(() => (window as any).__fixtureCalls.email)).toBe(0);
    await page.reload(); await expect(page.getByRole('heading', { name: 'Verify your email.' })).toBeVisible();
    await page.goto('/movie/1'); await expect(page).toHaveURL(/\/verify-email$/);
    expect(await page.evaluate(() => (window as any).__fixtureCalls.home)).toBe(0);
    await page.getByRole('button', { name: 'I’ve verified my email' }).click();
    await expect(page.getByRole('status')).toContainText('Your email is not verified yet'); await expect(page).toHaveURL(/\/verify-email$/);
    await page.evaluate(() => { (window as any).__linkVerified = true; });
    await page.getByRole('button', { name: 'I’ve verified my email' }).click();
    await expect(page).toHaveURL(/\/home$/); await expect(page.getByText('Verified Home fixture')).toBeVisible();
});

test('verification resend recovers from failure and applies a cooldown', async ({ page }) => {
    await fixture(page); await page.goto('/verify-email');
    await page.evaluate(() => { (window as any).__sendFails = true; });
    await page.getByRole('button', { name: 'Send verification email', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Check your connection');
    await expect(page.getByRole('button', { name: 'Send verification email', exact: true })).toBeEnabled();
    await page.evaluate(() => { (window as any).__sendFails = false; });
    await page.getByRole('button', { name: 'Send verification email', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Verification email sent'); await expect(page.getByRole('button', { name: 'Resend in 60s' })).toBeDisabled();
    expect(await page.evaluate(() => (window as any).__fixtureCalls.send)).toBe(2);
});

test('a pending account can delete itself; a wrong password preserves the account and allows retry', async ({ page }) => {
    await fixture(page); await page.goto('/verify-email'); await page.getByRole('button', { name: 'Delete account', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete account confirmation' }); await expect(dialog.getByRole('heading', { name: 'Delete account?' })).toBeVisible();
    await dialog.getByLabel('Confirm your password').fill('wrong-password'); await dialog.getByRole('button', { name: 'Delete account', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('That email or password does not match'); await expect(dialog.getByLabel('Confirm your password')).toHaveValue('');
    await dialog.getByLabel('Confirm your password').fill('correct-password'); await dialog.getByRole('button', { name: 'Delete account', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/); await expect(page.getByRole('heading', { name: 'Sign in to Filmee.' })).toBeVisible();
    expect(await page.evaluate(() => (window as any).__fixtureUser)).toBeNull();
});

test('legacy members keep access and pending members can sign out', async ({ page }) => {
    await fixture(page, 'legacy'); await page.goto('/verify-email'); await expect(page).toHaveURL(/\/home$/); await expect(page.getByText('Verified Home fixture')).toBeVisible();
    await page.evaluate(account => { (window as any).__publishFixture(account); }, account);
    await expect(page).toHaveURL(/\/verify-email$/); await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
});


test('a deletion network failure preserves the account and supports retry', async ({ page }) => {
    await fixture(page); await page.goto('/verify-email');
    await page.evaluate(() => { (window as any).__deleteUnavailable = true; });
    await page.getByRole('button', { name: 'Delete account', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete account confirmation' });
    await dialog.getByLabel('Confirm your password').fill('correct-password');
    await dialog.getByRole('button', { name: 'Delete account', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('Check your connection');
    expect(await page.evaluate(() => (window as any).__fixtureUser.id)).toBe(account.id);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('heading', { name: 'Verify your email.' })).toBeVisible();
});

test('interrupted deletion survives refresh and offers a password-confirmed retry without mounting member pages', async ({ page }) => {
    await fixture(page); await page.goto('/verify-email');
    await page.evaluate(() => { (window as any).__publishFixture({ ...(window as any).__fixtureUser, accountDeletionPending: true, emailVerified: true }); });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Finish deleting your account.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'I’ve verified my email' })).toHaveCount(0);
    await page.goto('/home');
    await expect(page).toHaveURL(/\/verify-email$/);
    await expect(page.getByRole('heading', { name: 'Finish deleting your account.' })).toBeVisible();
    expect(await page.evaluate(() => (window as any).__fixtureCalls.home)).toBe(0);
    await page.getByRole('button', { name: 'Delete account', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete account confirmation' });
    await dialog.getByLabel('Confirm your password').fill('correct-password');
    await dialog.getByRole('button', { name: 'Delete account', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
});


test('shows deletion progress and prevents repeated submits while cleanup is running', async ({ page }) => {
    await fixture(page); await page.goto('/verify-email');
    await page.evaluate(() => { (window as any).__slowDelete = true; });
    await page.getByRole('button', { name: 'Delete account', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete account confirmation' });
    await dialog.getByLabel('Confirm your password').fill('correct-password');
    await dialog.getByRole('button', { name: 'Delete account', exact: true }).click();
    await expect(dialog.getByRole('status')).toContainText('Removing your lists and connections');
    await expect(dialog.getByRole('button', { name: 'Deleting account…' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog.getByRole('heading', { name: 'Delete account?' })).toBeVisible();
    await expect(dialog.getByRole('status')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__fixtureCalls.delete)).toBe(1);
    await page.evaluate(() => { (window as any).__finishDelete(); });
    await expect(page).toHaveURL(/\/login$/);
});


test('shows initial email delivery on the verification page and offers retry after delivery failure', async ({ page }) => {
    await fixture(page, 'guest'); await page.goto('/signup');
    await page.getByLabel('Full name').fill('Film fan');
    await page.getByLabel('Email address').fill(account.email);
    await page.getByLabel('Password', { exact: true }).fill('correct-password');
    await page.getByRole('button', { name: 'Continue to profile' }).click();
    await page.getByLabel('Username', { exact: true }).fill(account.username);
    await page.evaluate(() => { (window as any).__sending = true; });
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await expect(page).toHaveURL(/\/verify-email$/);
    await expect(page.getByText(/Your account is created. Sending a verification link to/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sending…', exact: true })).toBeDisabled();
    expect(await page.evaluate(() => (window as any).__fixtureCalls.register)).toBe(1);
    await page.evaluate(() => { (window as any).__sending = false; });
    await page.getByRole('button', { name: 'Send verification email', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Verification email sent');
    expect(await page.evaluate(() => (window as any).__fixtureCalls.send)).toBe(1);
    expect(await page.evaluate(() => (window as any).__fixtureCalls.register)).toBe(1);
});
