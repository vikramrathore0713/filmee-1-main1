import { expect, test, type Page } from '@playwright/test';

const fixture = '/tests/e2e/fixtures/profile-menu.html';
const data = `
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
const role = new URLSearchParams(location.search).get('role') || 'own';
const subject = { id: 'author', username: new URLSearchParams(location.search).get('username') || 'avery', displayName: 'Avery Stone', bio: 'Good films. Great conversations.', isProfileSetup: true, profileImageUrl: '/filmee-mark.svg' };
if (role === 'approver') Object.assign(subject, { id: '5kvpp31VZISnXojZQRFwzbcZvtp2', username: 'iamharryghai' });
const viewer = role === 'own' || role === 'approver' ? subject : role === 'guest' ? null : { ...subject, id: role === 'moderator' ? 'fsvk8oEyojbDkvSWdM68LdNUGvA3' : role, username: role === 'moderator' ? 'teamfilmee' : role, isAdmin: role === 'admin' };
window.__profileMenuFixture = { suspensions: [], syncs: [], logouts: 0 };
export const mockDb = {
 currentUser: viewer,
 getMe: async () => viewer, getUserByUsername: async () => subject, getUser: async () => subject,
 subscribeToUserStats: (_username, _id, callback) => { callback({ dialogsCount: 0, reviewsCount: 0, watchedCount: 0, watchlistCount: 0, followersCount: 1, isPartial: false }); return () => {}; },
 subscribeToUserMovieInterests: (_id, callback) => { callback([]); return () => {}; },
 subscribeToUserDialogs: (_id, _username, callback) => { callback([]); return () => {}; },
 subscribeToUserReviews: (_id, callback) => { callback([]); return () => {}; },
 subscribeToFollowers: (_id, callback) => { callback(1, [], true); return () => {}; },
 getUserMoviesByUserId: async () => [], isFollowing: async () => false,
 suspendUser: async id => { window.__profileMenuFixture.suspensions.push([id, true]); subject.isSuspended = true; },
 unsuspendUser: async id => { window.__profileMenuFixture.suspensions.push([id, false]); subject.isSuspended = false; },
 syncUserData: async id => { window.__profileMenuFixture.syncs.push(id); },
 logout: async () => { window.__profileMenuFixture.logouts += 1; },
};`;

test.beforeEach(async ({ page }) => {
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: data }));
    await page.route('https://**/*', route => route.abort());
});

async function open(page: Page) {
    await expect(page.getByRole('heading', { name: 'Avery Stone', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'More profile actions', exact: true }).click();
    await expect(page.getByRole('menu', { name: 'Profile actions' })).toBeVisible();
}

async function checkBounds(page: Page) {
    const menu = page.getByRole('menu', { name: 'Profile actions' });
    await expect.poll(async () => {
        const box = (await menu.boundingBox())!;
        const viewport = page.viewportSize()!;
        return box.x >= 7 && box.x + box.width <= viewport.width - 7 && box.y >= 7 && box.y + box.height <= viewport.height - 64 - 7;
    }).toBe(true);
    for (const item of await menu.getByRole('menuitem').all()) {
        await item.scrollIntoViewIfNeeded();
        const box = (await item.boundingBox())!;
        const viewport = page.viewportSize()!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - 64);
        const centerIsItem = await item.evaluate(element => {
            const rect = element.getBoundingClientRect();
            return element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
        });
        expect(centerIsItem).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const width of [320, 390, 430, 1440]) {
    for (const role of ['own', 'moderator']) {
        test(`${role} menu fits ${width}px with every option reachable`, async ({ page }) => {
            const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
            await page.setViewportSize({ width, height: 844 });
            await page.goto(`${fixture}?role=${role}`);
            await open(page);
            await checkBounds(page);
            const expected = role === 'own' ? ['Change photo', 'Copy profile link', 'Sign out'] : ['Suspend account'];
            expect(await page.getByRole('menuitem').allTextContents()).toEqual(expected);
            await page.screenshot({ path: test.info().outputPath(`profile-${role}-${width}.png`) });
            await page.keyboard.press('Escape');
            await expect(page.getByRole('menu')).toHaveCount(0);
            await expect(page.getByRole('button', { name: 'More profile actions' })).toBeFocused();
            expect(errors).toEqual([]);
        });
    }
}

test('left-anchored moderator actions still suspend and restore exactly once', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(`${fixture}?role=moderator`);
    await open(page); await checkBounds(page);
    await page.getByRole('menuitem', { name: 'Suspend account', exact: true }).click();
    await page.getByRole('dialog', { name: 'Suspend account?' }).getByRole('button', { name: 'Suspend account', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__profileMenuFixture.suspensions)).toEqual([['author', true]]);
    await open(page);
    await page.getByRole('menuitem', { name: 'Restore account', exact: true }).click();
    await page.getByRole('dialog', { name: 'Restore account?' }).getByRole('button', { name: 'Restore account', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__profileMenuFixture.suspensions)).toEqual([['author', true], ['author', false]]);
});

test('approval and admin sync actions preserve their existing permissions and handlers', async ({ page }) => {
    await page.goto(`${fixture}?role=approver`); await open(page);
    await page.getByRole('menuitem', { name: 'Approval', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Leaderboard approval' })).toBeVisible();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.goto(`${fixture}?role=admin`); await open(page);
    await page.getByRole('menuitem', { name: 'Sync user data', exact: true }).click();
    await page.getByRole('dialog', { name: 'Sync user data?' }).getByRole('button', { name: 'Sync data' }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__profileMenuFixture.syncs)).toEqual(['author']);
});

test('owner sharing and sign-out actions remain connected and dismiss the menu', async ({ page }) => {
    await page.addInitScript(() => {
        (window as any).__copiedProfileLinks = [];
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
            writeText: async (text: string) => { (window as any).__copiedProfileLinks.push(text); },
        } });
    });
    await page.goto(`${fixture}?role=own`); await open(page);
    await page.getByRole('menuitem', { name: 'Copy profile link', exact: true }).click();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => (window as any).__copiedProfileLinks)).toEqual(['https://filmeeweb.com/profile/avery']);
    await expect(page.getByRole('dialog', { name: 'Share profile card' }).getByRole('heading', { name: 'Share your profile' })).toBeVisible();
    await page.getByRole('button', { name: 'Close profile share' }).click();
    await open(page);
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Filmee home' })).toBeVisible();
    await expect(page.getByRole('menu')).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__profileMenuFixture.logouts)).toBe(1);
});

const sharingData = data
    .replace("bio: 'Good films. Great conversations.'", "bio: 'Love Comedy, Horror and Shah Rukh Khan.', verificationBadge: 'blue'")
    .replace('dialogsCount: 0, reviewsCount: 0, watchedCount: 0', 'dialogsCount: 20, reviewsCount: 20, watchedCount: 34')
    .replace('followersCount: 1', 'followersCount: 51')
    .replace('callback(1, [], true)', 'callback(51, [], true)')
    .replace('callback([]); return () => {}; },\n subscribeToUserDialogs', "callback([{ id: 'interest1', movie: { id: '1', title: 'Love & War', release_date: '2027-01-21', poster: '/filmee-mark.svg' } }, { id: 'interest2', movie: { id: '2', title: 'Jailer 2', release_date: '2026-10-15', poster: '/filmee-mark.svg' } }]); return () => {}; },\n subscribeToUserDialogs");

async function sharingFixture(page: Page, supportsFiles = true) {
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: sharingData }));
    await page.addInitScript(({ supportsFiles }) => {
        (window as any).__profileShareCalls = [];
        (window as any).__profileCopies = [];
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (value: string) => { (window as any).__profileCopies.push(value); } } });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => supportsFiles });
        Object.defineProperty(navigator, 'share', { configurable: true, value: async (value: ShareData) => {
            const file = value.files![0];
            const activation = navigator.userActivation.isActive;
            const bytes = new Uint8Array(await file.arrayBuffer());
            (window as any).__profileShareCalls.push({ url: value.url, type: file.type, name: file.name, size: file.size,
                signature: Array.from(bytes.slice(0, 8)), width: new DataView(bytes.buffer).getUint32(16), height: new DataView(bytes.buffer).getUint32(20), activation });
        } });
    }, { supportsFiles });
    await page.goto(`${fixture}?role=own&username=iamharryghai`);
}

for (const width of [320, 393, 1440]) {
    test(`profile card sends a real PNG and username link together at ${width}px`, async ({ page }) => {
        const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
        await page.setViewportSize({ width, height: 844 });
        await sharingFixture(page);
        await open(page);
        await page.getByRole('menuitem', { name: 'Copy profile link' }).click();
        const sheet = page.getByRole('dialog', { name: 'Share profile card' });
        await expect(sheet.getByRole('button', { name: 'Share image', exact: true })).toBeEnabled();
        await expect.poll(() => page.evaluate(() => (window as any).__profileCopies)).toEqual(['https://filmeeweb.com/profile/iamharryghai']);
        await expect(sheet.getByRole('img', { name: 'Profile card for @iamharryghai' })).toBeVisible();
        await page.screenshot({ path: test.info().outputPath(`profile-card-${width}.png`) });
        await sheet.getByRole('button', { name: 'Share image', exact: true }).click();
        await expect.poll(() => page.evaluate(() => (window as any).__profileShareCalls.length)).toBe(1);
        const [shared] = await page.evaluate(() => (window as any).__profileShareCalls);
        expect(shared).toMatchObject({ url: 'https://filmeeweb.com/profile/iamharryghai', type: 'image/png', name: 'filmee-iamharryghai-profile.png', width: 1200, height: 1280, activation: true });
        expect(shared.signature).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
        expect(shared.size).toBeGreaterThan(15_000);
        const downloading = page.waitForEvent('download');
        await sheet.getByRole('button', { name: 'Download image', exact: true }).click();
        const download = await downloading;
        expect(download.suggestedFilename()).toBe('filmee-iamharryghai-profile.png');
        await download.saveAs(test.info().outputPath('profile-card.png'));
        await sheet.getByRole('button', { name: 'Close profile share' }).click();
        expect(errors).toEqual([]);
    });
}

test('unsupported file sharing downloads the card without invoking native sharing', async ({ page }) => {
    await sharingFixture(page, false); await open(page);
    await page.getByRole('menuitem', { name: 'Copy profile link' }).click();
    const button = page.getByRole('button', { name: 'Share image', exact: true });
    await expect(button).toBeEnabled();
    const downloaded = page.waitForEvent('download'); await button.click();
    expect((await downloaded).suggestedFilename()).toBe('filmee-iamharryghai-profile.png');
    expect(await page.evaluate(() => (window as any).__profileShareCalls)).toEqual([]);
});

test('edit-profile copy and X actions open the same image-and-link share card using saved fields', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 740 });
    await sharingFixture(page);
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Edit profile settings' });
    await settings.getByLabel('Username', { exact: true }).fill('unsavedhandle');
    await settings.getByRole('button', { name: 'Copy Link', exact: true }).click();
    const card = page.getByRole('dialog', { name: 'Share profile card' });
    await expect(card.getByRole('button', { name: 'Share image', exact: true })).toBeEnabled();
    await expect(card.getByText('https://filmeeweb.com/profile/iamharryghai', { exact: true })).toBeVisible();
    await card.getByRole('button', { name: 'Close profile share' }).click();
    await settings.getByRole('button', { name: 'Share on X', exact: true }).click();
    await expect(card.getByRole('button', { name: 'Share image', exact: true })).toBeEnabled();
    await card.getByRole('button', { name: 'Share image', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__profileShareCalls.length)).toBe(1);
});

for (const mode of ['browser', 'installed PWA']) {
    for (const username of ['AaoGhumaKLeLu', 'teamfilmee']) {
        test(`settings shares @${username} on filmeeweb.com in ${mode}`, async ({ page }) => {
            const errors: string[] = [];
            page.on('pageerror', error => errors.push(error.message));
            await page.addInitScript(({ installed }) => {
                Object.defineProperty(navigator, 'standalone', { configurable: true, value: installed });
                (window as any).__copiedProfileLinks = [];
                (window as any).__sharedProfileWindows = [];
                Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
                    writeText: async (text: string) => { (window as any).__copiedProfileLinks.push(text); },
                } });
                window.open = (url, target, features) => {
                    (window as any).__sharedProfileWindows.push({ url: String(url), target, features });
                    return null;
                };
            }, { installed: mode === 'installed PWA' });
            await page.goto(`${fixture}?role=own&username=${username}`);
            await page.getByRole('button', { name: 'Edit profile', exact: true }).click();
            const settings = page.getByRole('dialog', { name: 'Edit profile settings' });
            await expect(settings.getByRole('heading', { name: 'Edit Profile', exact: true })).toBeVisible();
            if (mode === 'installed PWA') {
                await expect(settings.getByRole('button', { name: 'Filmee is installed' })).toBeDisabled();
            }
            await settings.getByRole('button', { name: 'Copy Link', exact: true }).click();
            const expected = `https://filmeeweb.com/profile/${username}`;
            await expect.poll(() => page.evaluate(() => (window as any).__copiedProfileLinks)).toEqual([expected]);
            await expect(page.getByRole('dialog', { name: 'Share profile card' }).getByRole('heading', { name: 'Share your profile' })).toBeVisible();
            await page.getByRole('button', { name: 'Close profile share' }).click();
            await expect(settings.getByRole('status').filter({ hasText: 'Profile link copied.' })).toHaveText('Profile link copied.');
            await settings.getByRole('button', { name: 'Share on X', exact: true }).click();
            await expect(page.getByRole('dialog', { name: 'Share profile card' }).getByRole('heading', { name: 'Share your profile' })).toBeVisible();
            await page.getByRole('button', { name: 'Share link on X', exact: true }).click();
            const shares = await page.evaluate(() => (window as any).__sharedProfileWindows);
            expect(shares).toHaveLength(1);
            const intent = new URL(shares[0].url);
            expect(intent.origin).toBe('https://twitter.com');
            expect(intent.searchParams.get('url')).toBe(expected);
            expect(intent.searchParams.get('text')).toBe('Check out my movie profile on Filmee! 🎬🍿');
            expect(shares[0].features).toContain('noopener,noreferrer');
            await page.screenshot({ path: test.info().outputPath(`profile-sharing-${username}-${mode.replace(' ', '-')}.png`) });
            expect(errors).toEqual([]);
        });
    }
}

test('ordinary visitors and guests do not acquire profile management actions', async ({ page }) => {
    for (const role of ['ordinary', 'guest']) {
        await page.goto(`${fixture}?role=${role}`);
        await expect(page.getByRole('heading', { name: 'Avery Stone', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'More profile actions' })).toHaveCount(0);
        await expect(page.getByRole('menuitem')).toHaveCount(0);
    }
});

test('the portal closes with a retained profile and never reappears on returning', async ({ page }) => {
    await page.goto(`${fixture}?role=moderator`); await open(page);
    // Navigate without pointer dismissal, as browser/history navigation does.
    await page.getByRole('button', { name: 'Home', exact: true }).evaluate((button: HTMLButtonElement) => button.click());
    await expect(page.getByRole('heading', { name: 'Filmee home' })).toBeVisible();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.getByRole('button', { name: 'Profile', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Avery Stone', exact: true })).toBeVisible();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'More profile actions' })).toHaveAttribute('aria-expanded', 'false');
});

test('menu follows a shortened visual viewport and keeps within simulated safe-area insets', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${fixture}?role=own`); await open(page);
    await page.evaluate(() => {
        document.documentElement.style.setProperty('--safe-area-left', '18px');
        document.documentElement.style.setProperty('--safe-area-right', '18px');
        document.documentElement.style.setProperty('--safe-area-top', '24px');
        document.documentElement.style.setProperty('--safe-area-bottom', '20px');
        Object.defineProperty(window.visualViewport!, 'height', { configurable: true, value: 430 });
        window.visualViewport!.dispatchEvent(new Event('resize'));
    });
    const menu = page.getByRole('menu');
    await expect.poll(async () => {
        const box = (await menu.boundingBox())!;
        return box.x >= 18 && box.x + box.width <= 372 && box.y >= 24 && box.y + box.height <= 410;
    }).toBe(true);
    await page.keyboard.press('End');
    await expect(page.getByRole('menuitem', { name: 'Sign out', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
});
