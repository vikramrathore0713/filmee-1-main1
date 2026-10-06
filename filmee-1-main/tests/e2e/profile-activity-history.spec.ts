import { expect, test } from '@playwright/test';

const profileHistory = `
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
const params = new URLSearchParams(location.search);
const viewer = { id:'reader', username:'reader', displayName:'Film fan', isProfileSetup:true };
const user = params.get('view') === 'other' ? { ...viewer, id:'author', username:'avery', displayName:'Avery' } : viewer;
const reviews = Array.from({length:34}, (_, index) => ({
 id:'review-' + index, userId:index === 33 ? undefined : user.id, userUsername:user.username, userDisplayName:user.displayName,
 text:'Historical review ' + index, movieId:'film-' + index, movieTitle:'Old film ' + index, movieYear:2025,
 moviePoster:'', rating:4, createdAt:new Date(Date.parse('2025-12-01T00:00:00Z') - index * 86400000).toISOString(),
 likes:0, comments:0, reposts:0, repostedBy:[]
}));
const dialogs = Array.from({length:4}, (_, index) => ({
 id:'dialog-' + index, userId:user.id, username:user.username, user:user.displayName,
 text:'Historical dialog ' + index, createdAt:new Date(Date.parse('2026-10-01T00:00:00Z') - index * 86400000).toISOString(),
 likes:0, comments:0, reposts:0, repostedBy:[]
}));
const repost = { ...reviews[0], id:'outside_' + user.id, originalId:'outside', isRetweet:true,
 userId:'outside-author', userUsername:'anotherfan', userDisplayName:'Another fan', text:'Reposted outside review',
 retweetedByUserId:user.id, retweetedByUsername:user.username, createdAt:'2026-10-02T00:00:00Z' };
window.__failReviewHistory = params.has('failReviews');
export const mockDb = {
 currentUser:viewer, getMe:async () => viewer, getUser:async () => user, getUserByUsername:async () => user,
 getBadgeEligibleReviewCount:async () => 34, getUserPredictions:async () => [], getUserMovieInterests:async () => [],
 subscribeToUserDialogs:(_id,_name,callback) => { callback(dialogs); return () => {}; },
 subscribeToUserReviews:(_id,callback,onError,_username) => {
  if (window.__failReviewHistory) onError(new Error('Review history unavailable'));
  else callback(reviews);
  return () => {};
 },
 subscribeToLegacyReposts:(collection,_id,_name,callback) => { callback(collection === 'reviews' ? [repost] : []); return () => {}; },
 subscribeToUserStats:(_name,_id,callback) => { callback({ dialogsCount:4,reviewsCount:34,watchedCount:34,watchlistCount:0,followersCount:0,isPartial:false }); return () => {}; },
 subscribeToFollowers:(_id,callback) => { callback(0,[],true); return () => {}; },
};
`;

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { configurable: true, value: true }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: profileHistory }));
    await page.route('https://**/*', route => route.abort());
});

for (const view of ['own', 'other']) {
    test(`${view} profile reveals all 38 original posts and its repost while scrolling`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/profile.html?view=${view}`);
        const posts = page.getByRole('article');
        await expect(page.getByRole('button', { name: 'Posts, 38', exact: true })).toBeVisible();
        await expect(posts).toHaveCount(20);
        await posts.last().scrollIntoViewIfNeeded();
        await expect(posts).toHaveCount(39);
        await expect(posts.filter({ hasText: 'Historical review 33' })).toHaveCount(1);
        await expect(posts.filter({ hasText: 'Historical dialog 3' })).toHaveCount(1);
        await expect(posts.filter({ hasText: 'Reposted outside review' })).toHaveCount(1);
        expect(new Set(await posts.allTextContents()).size).toBe(39);
        await expect(page.locator('[data-activity-loader]')).toHaveCount(0);
    });
}

test('five visible items do not hide a failed history source; retry restores all posts', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/profile.html?failReviews=1');
    const posts = page.getByRole('article');
    await expect(page.getByRole('button', { name: 'Posts, 38', exact: true })).toBeVisible();
    await expect(posts).toHaveCount(5);
    await expect(page.getByText(/Some activity couldn't be loaded/)).toBeVisible();
    await page.evaluate(() => { (window as any).__failReviewHistory = false; });
    await page.getByRole('button', { name: 'Retry activity', exact: true }).click();
    await expect(posts).toHaveCount(20);
    await expect(page.getByText(/Some activity couldn't be loaded/)).toHaveCount(0);
    await posts.last().scrollIntoViewIfNeeded();
    await expect(posts).toHaveCount(39);
});
