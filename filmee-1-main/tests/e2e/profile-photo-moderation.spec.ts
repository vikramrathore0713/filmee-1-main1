import { expect, test, type Page } from '@playwright/test';

const fixtureUrl = '/tests/e2e/fixtures/profile-photo-moderation.html';
const data = `
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
const params = new URLSearchParams(location.search);
const subject = { id: 'author', username: 'avery', displayName: 'Avery Stone', isProfileSetup: true, profileImageUrl: '/filmee-mark.svg' };
const viewer = !params.has('other') ? subject : { ...subject, id: params.has('moderator') ? 'fsvk8oEyojbDkvSWdM68LdNUGvA3' : 'ordinary', username: params.has('moderator') ? 'teamfilmee' : 'ordinary' };
let dialogs = [
 { id: 'legacy-photo', username: 'avery', user: 'Avery Stone', text: 'Old post with an image.', imageUrl: '/filmee-mark.svg', createdAt: '2025-01-01T00:00:00Z' },
 { id: 'video', userId: 'author', username: 'avery', user: 'Avery Stone', text: 'Old post with a video.', videoUrl: '/clip.mp4', createdAt: '2025-01-02T00:00:00Z' },
];
let reviews = [{ id: 'review', userId: 'author', userUsername: 'avery', userDisplayName: 'Avery Stone', text: 'A review to moderate.', movieId: '1', movieTitle: 'Interstellar', moviePoster: '', rating: 4, createdAt: '2025-01-03T00:00:00Z' }];
const dialogListeners = new Set(); const reviewListeners = new Set();
const f = window.__profileFixture = { loads: 0, subscriptions: 0, uploads: 0, saves: 0, deletes: [], suspensions: [], saveOptions: null, releaseUpload: null, releaseSave: null, releaseDelete: null };
export const mockDb = {
 currentUser: viewer,
 getMe: async () => { ++f.loads; return viewer; }, getUserByUsername: async () => subject,
 getBadgeEligibleReviewCount: async () => 1,
 subscribeToUserStats: (_username, _id, callback) => { ++f.subscriptions; callback({ dialogsCount: dialogs.length, reviewsCount: reviews.length, watchedCount: 0, watchlistCount: 0, followersCount: 0, isPartial: false }); return () => {}; },
 subscribeToUserMovieInterests: (_id, callback) => { ++f.subscriptions; callback([]); return () => {}; },
 subscribeToUserDialogs: (_id, _username, callback) => { ++f.subscriptions; dialogListeners.add(callback); callback(dialogs); return () => dialogListeners.delete(callback); },
 subscribeToUserReviews: (_id, callback) => { ++f.subscriptions; reviewListeners.add(callback); callback(reviews); return () => reviewListeners.delete(callback); },
 subscribeToFollowers: (_id, callback) => { ++f.subscriptions; callback(0, [], true); return () => {}; },
 getUserMoviesByUserId: async () => [], isFollowing: async () => false,
 uploadImage: () => { ++f.uploads; return new Promise(resolve => f.releaseUpload = () => resolve('/api/media?id=slow-avatar')); },
 updateUser: (_id, updates, options) => { ++f.saves; f.saveOptions = options; return new Promise((resolve, reject) => f.releaseSave = fail => {
   if (fail) return reject(new Error('Profile write failed'));
   Object.assign(subject, updates); Object.assign(viewer, updates); resolve(subject);
 }); },
 deleteDialog: id => { f.deletes.push(id); return new Promise((resolve, reject) => f.releaseDelete = fail => {
   if (fail) return reject(new Error('Delete failed'));
   dialogs = dialogs.filter(post => post.id !== id); dialogListeners.forEach(callback => callback(dialogs)); resolve();
 }); },
 deleteReview: id => { f.deletes.push(id); reviews = reviews.filter(post => post.id !== id); reviewListeners.forEach(callback => callback(reviews)); return Promise.resolve(); },
 suspendUser: async id => { f.suspensions.push([id, true]); subject.isSuspended = true; },
 unsuspendUser: async id => { f.suspensions.push([id, false]); subject.isSuspended = false; },
};`;

async function command(page: Page, key: string, fail = false) {
    await page.evaluate(({ key, fail }) => (window as any).__profileFixture[key](fail), { key, fail });
}
async function chooseCrop(page: Page) {
    const image = await page.evaluate(() => {
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 400;
        const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#9c7ee5'; ctx.fillRect(0, 0, 400, 400);
        return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.locator('input[type=file]').setInputFiles({ name: 'new-photo.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') });
    await expect(page.getByRole('button', { name: 'Save Photo', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Save Photo', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__profileFixture.uploads)).toBe(1);
}
async function deletePost(page: Page, text: string) {
    const card = page.getByRole('article').filter({ hasText: text });
    await card.getByRole('button', { name: 'More options', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
}
test.beforeEach(async ({ page }) => {
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: data }));
    await page.route('https://**/*', route => route.abort());
    await page.route('**/clip.mp4', route => route.fulfill({ status: 404 }));
    await page.route('**/api/media?id=slow-avatar*', route => route.abort());
});

test('photo save waits for durable writes, then shows the crop without refetching profile data', async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto(fixtureUrl);
    await expect(page.getByRole('heading', { name: 'Avery Stone', exact: true })).toBeVisible();
    const counts = await page.evaluate(() => ({ loads: (window as any).__profileFixture.loads, subscriptions: (window as any).__profileFixture.subscriptions }));
    await chooseCrop(page);
    await expect(page.getByRole('button', { name: 'Saving...', exact: true })).toBeDisabled();
    await command(page, 'releaseUpload');
    await expect.poll(() => page.evaluate(() => (window as any).__profileFixture.saves)).toBe(1);
    await expect(page.getByRole('button', { name: 'Saving...', exact: true })).toBeDisabled();
    await command(page, 'releaseSave');
    await expect(page.getByRole('button', { name: 'Saving...', exact: true })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Avery Stone' }).getByRole('img', { name: 'Avery Stone' })).toHaveAttribute('src', /^blob:/);
    expect(await page.evaluate(() => ({ loads: (window as any).__profileFixture.loads, subscriptions: (window as any).__profileFixture.subscriptions }))).toEqual(counts);
    expect(await page.evaluate(() => (window as any).__profileFixture.saveOptions)).toEqual({ waitForContentSync: false });
    await page.screenshot({ path: test.info().outputPath('saved-crop.png') });
    expect(errors).toEqual([]);
});

test('failed profile save preserves the original avatar and allows retry', async ({ page }) => {
    await page.goto(fixtureUrl); await chooseCrop(page); await command(page, 'releaseUpload');
    await expect.poll(() => page.evaluate(() => (window as any).__profileFixture.saves)).toBe(1);
    await command(page, 'releaseSave', true);
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
    await expect(page.locator('[aria-labelledby="profile-name"] img[alt="Avery Stone"]').first()).toHaveAttribute('src', '/filmee-mark.svg');
    await page.getByRole('button', { name: 'Save Photo', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__profileFixture.uploads)).toBe(2);
    await command(page, 'releaseUpload');
    await expect.poll(() => page.evaluate(() => (window as any).__profileFixture.saves)).toBe(2);
    await command(page, 'releaseSave');
    await expect(page.getByRole('button', { name: 'Saving...', exact: true })).toHaveCount(0);
});

test('teamfilmee removes old attached posts and reviews from the author Activity and can suspend/restore', async ({ page }) => {
    await page.goto(`${fixtureUrl}?other=1&moderator=1`);
    for (const text of ['Old post with an image.', 'Old post with a video.']) {
        await deletePost(page, text);
        await expect.poll(() => page.evaluate(() => (window as any).__profileFixture.deletes.length)).toBe(text.includes('image') ? 1 : 2);
        await command(page, 'releaseDelete');
        await expect(page.getByRole('article').filter({ hasText: text })).toHaveCount(0);
    }
    await deletePost(page, 'A review to moderate.');
    await expect(page.getByRole('article')).toHaveCount(0);
    await expect(page.getByText('Activity is unavailable right now.')).toHaveCount(0);
    await expect(page.getByText('No activity yet.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Posts, 0', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'More profile actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Suspend account', exact: true }).click();
    await page.getByRole('dialog', { name: 'Suspend account?' }).getByRole('button', { name: 'Suspend account', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__profileFixture.suspensions)).toEqual([['author', true]]);
    await page.getByRole('button', { name: 'More profile actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Restore account', exact: true }).click();
    await page.getByRole('dialog', { name: 'Restore account?' }).getByRole('button', { name: 'Restore account', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__profileFixture.suspensions)).toEqual([['author', true], ['author', false]]);
    expect(await page.evaluate(() => (window as any).__profileFixture.deletes)).toEqual(['legacy-photo', 'video', 'review']);
    await page.screenshot({ path: test.info().outputPath('moderated-profile.png') });
});

test('a failed moderation delete keeps the post visible and reports the failure', async ({ page }) => {
    await page.goto(`${fixtureUrl}?other=1&moderator=1`);
    await deletePost(page, 'Old post with an image.');
    await expect.poll(() => page.evaluate(() => (window as any).__profileFixture.deletes)).toEqual(['legacy-photo']);
    await command(page, 'releaseDelete', true);
    await expect(page.getByRole('article').filter({ hasText: 'Old post with an image.' })).toHaveCount(1);
    await expect(page.getByRole('alert').filter({ hasText: /could not|Delete failed/ })).toBeVisible();
});

test('ordinary users have no delete or suspension controls for another profile', async ({ page }) => {
    await page.goto(`${fixtureUrl}?other=1`);
    await expect(page.getByRole('heading', { name: 'Avery Stone', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'More profile actions' })).toHaveCount(0);
    await page.getByRole('article').filter({ hasText: 'Old post with an image.' }).getByRole('button', { name: 'More options' }).click();
    await expect(page.getByRole('menuitem', { name: 'Delete', exact: true })).toHaveCount(0);
});
