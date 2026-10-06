import { expect, test, type Locator } from '@playwright/test';

test.setTimeout(60_000);

const dataModule = `
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
const params = new URLSearchParams(location.search);
const type = params.get('type'); const own = params.get('own') === 'true';
const viewer = { id:'member', username:'member', displayName:'Film fan', isProfileSetup:true, profileImageUrl:'/filmee-mark.svg' };
const post = { id:'original', userId:own ? 'member' : 'other', username:own ? 'member' : 'other', user:own ? 'Film fan' : 'Other fan',
 userUsername:own ? 'member' : 'other', userDisplayName:own ? 'Film fan' : 'Other fan', userAvatar:'/filmee-mark.svg',
 text:'Target post', movieId:'film', movieTitle:'A film', moviePoster:'/filmee-mark.svg', movieBackdrop:'/filmee-mark.svg', movieYear:'2026', rating:4,
 createdAt:'2026-10-01T00:00:00.000Z', likes:0, comments:0, reposts:1, repostedBy:['member'] };
const sentinel = { ...post, id:'keep', text:'Keep this original', userId:'member', username:'member', user:'Film fan',
 userUsername:'member', userDisplayName:'Film fan', reposts:0, repostedBy:[] };
let wrapper = { ...post, id:'original_member', isRetweet:true, originalId:'original', retweetedByUserId:'member',
 retweetedByUsername:'member', createdAt:'2026-10-02T00:00:00.000Z' };
const dialogListeners = new Set(), reviewListeners = new Set(), feedListeners = new Set();
const clone = item => ({...item, repostedBy:[...item.repostedBy]});
const profilePosts = () => [sentinel, ...(own ? [post] : []), ...(wrapper ? [wrapper] : [])].map(clone);
const emit = () => {
 dialogListeners.forEach(cb => cb(type === 'dialog' ? profilePosts() : []));
 reviewListeners.forEach(cb => cb(type === 'review' ? profilePosts() : []));
 feedListeners.forEach(cb => cb([clone(post)]));
};
const toggle = async (id, enabled) => {
 window.__repostWrites = (window.__repostWrites || 0) + 1;
 if (window.__failUndo) { window.__failUndo = false; throw new Error('offline'); }
 await new Promise(resolve => setTimeout(resolve, params.has('slow') ? 450 : 40));
 post.repostedBy = enabled ? ['member'] : []; post.reposts = enabled ? 1 : 0;
 wrapper = enabled ? { ...post, id:'original_member', isRetweet:true, originalId:'original', retweetedByUserId:'member',
 retweetedByUsername:'member', createdAt:'2026-10-02T00:00:00.000Z' } : null;
 emit();
};
export const mockDb = {
 currentUser:viewer, getMe:async () => viewer, getUser:async () => viewer, getUserByUsername:async () => viewer,
 getUserDialogs:async () => type === 'dialog' ? profilePosts() : [],
 subscribeToUserDialogs:(_id,_name,cb) => { dialogListeners.add(cb); cb(type === 'dialog' ? profilePosts() : []); return () => dialogListeners.delete(cb); },
 subscribeToUserReviews:(_id,cb) => { reviewListeners.add(cb); cb(type === 'review' ? profilePosts() : []); return () => reviewListeners.delete(cb); },
 subscribeToDialogs:cb => { feedListeners.add(cb); cb([clone(post)]); return () => feedListeners.delete(cb); },
 subscribeToReviews:cb => { feedListeners.add(cb); cb([clone(post)]); return () => feedListeners.delete(cb); },
 toggleDialogRepost:toggle, toggleReviewRepost:toggle,
 getBadgeEligibleReviewCount:async () => 1, getBadgeEligibleReviewCounts:async () => ({}),
 subscribeToUserStats:(_name,_id,cb) => { cb({dialogsCount:1,reviewsCount:1,watchedCount:0,watchlistCount:0,followersCount:0,isPartial:false}); return () => {}; },
 subscribeToFollowers:(_id,cb) => { cb(0,[],true); return () => {}; }, getUserMovieInterests:async () => [], getUserPredictions:async () => [],
 getComments:async () => [], getUserStats:async () => ({reviewsCount:1}), getReview:async () => ({...post}),
};
`;

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { configurable: true, value: true }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: dataModule }));
    await page.route('https://**/*', route => route.abort());
});

async function undo(card: Locator) {
    await card.getByRole('button', { name: 'Remove repost. 1 reposts' }).click();
    await card.getByRole('menuitem', { name: 'Undo repost' }).click();
}

for (const type of ['dialog', 'review']) for (const own of [false, true]) {
    test(`${type} own=${own}: Undo in details removes profile copy and preserves originals`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/profile-reposts.html?type=${type}&own=${own}`);
        const cards = page.getByRole('article');
        await expect(cards).toHaveCount(own ? 3 : 2);
        const target = cards.filter({ hasText: 'Target post' }).last();
        await target.getByText('Target post', { exact: true }).click();
        const detail = page.getByRole('dialog', { name: type === 'dialog' ? 'Post conversation' : 'Review', exact: true });
        await expect(detail.getByRole('button', { name: type === 'dialog' ? 'Close post details' : 'Go back', exact: true })).toBeVisible();
        await undo(detail);
        await expect(detail.getByRole('button', { name: 'Repost. 0 reposts' })).toBeEnabled();
        await detail.getByRole('button', { name: type === 'dialog' ? 'Close post details' : 'Go back', exact: true }).click();
        await expect(detail).toHaveCount(0);
        await expect(cards).toHaveCount(own ? 2 : 1);
        await expect(cards.filter({ hasText: 'Keep this original' })).toHaveCount(1);
        await expect(cards.filter({ hasText: 'Target post' })).toHaveCount(own ? 1 : 0);
        expect(await page.evaluate(() => (window as any).__repostWrites)).toBe(1);
        await page.getByRole('button', { name: 'Go to feed', exact: true }).click();
        await expect(cards.filter({ hasText: 'Target post' })).toHaveCount(1);
        await expect(cards.getByRole('button', { name: 'Repost. 0 reposts' })).toBeEnabled();
        await page.getByRole('button', { name: 'Go to profile', exact: true }).click();
        await expect(cards).toHaveCount(own ? 2 : 1);
    });
}

for (const type of ['dialog', 'review']) {
    test(`${type}: feed Undo/repost keeps a retained profile current over repeated navigation`, async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 740 });
        await page.goto(`/tests/e2e/fixtures/profile-reposts.html?type=${type}&own=false&slow=1`);
        const cards = page.getByRole('article');
        await expect(cards).toHaveCount(2);
        await page.evaluate(() => { (window as any).__profileNode = document.getElementById('profile-name'); });
        for (let cycle = 0; cycle < 2; cycle++) {
            await page.getByRole('button', { name: 'Go to feed', exact: true }).click();
            await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', '/home');
            const target = cards.filter({ hasText: 'Target post' });
            await target.scrollIntoViewIfNeeded();
            await undo(target);
            const repost = target.getByRole('button', { name: 'Repost. 0 reposts' });
            await expect(repost).toBeDisabled();
            // Rapid taps while the request is pending must not make another write.
            const bounds = (await repost.boundingBox())!;
            await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
            await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
            await expect(repost).toBeEnabled();
            await page.getByRole('button', { name: 'Go to profile', exact: true }).click();
            await expect(cards).toHaveCount(1);
            expect(await page.evaluate(() => (window as any).__profileNode === document.getElementById('profile-name'))).toBe(true);
            await page.getByRole('button', { name: 'Go to feed', exact: true }).click();
            await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', '/home');
            await target.scrollIntoViewIfNeeded();
            await repost.click();
            await target.getByRole('menuitem', { name: 'Repost', exact: true }).click();
            await expect(target.getByRole('button', { name: 'Remove repost. 1 reposts' })).toBeEnabled();
            await page.getByRole('button', { name: 'Go to profile', exact: true }).click();
            await expect(cards).toHaveCount(2);
        }
        expect(await page.evaluate(() => (window as any).__repostWrites)).toBe(4);
    });
}

test('failed profile Undo keeps its activity and retries successfully', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/profile-reposts.html?type=dialog&own=false');
    const cards = page.getByRole('article');
    await expect(cards).toHaveCount(2);
    await page.evaluate(() => { (window as any).__failUndo = true; });
    const target = cards.filter({ hasText: 'Target post' });
    await undo(target);
    await expect(target.getByRole('alert')).toContainText("Couldn't update repost");
    await expect(cards).toHaveCount(2);
    await undo(target);
    await expect(cards).toHaveCount(1);
});
