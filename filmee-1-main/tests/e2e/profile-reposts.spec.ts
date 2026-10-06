import { expect, test, type Locator } from '@playwright/test';

test.setTimeout(60_000);

const dataModule = `
import { publishRepostActivity } from '/utils/postActivityEvents.ts';
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
const params = new URLSearchParams(location.search);
const type = params.get('type'); const own = params.get('own') === 'true'; const legacy = params.has('legacy');
const viewer = { id:'member', username:'member', displayName:'Film fan', isProfileSetup:true, profileImageUrl:'/filmee-mark.svg', lastHomeOpenedAt:'2026-10-01T00:00:00.000Z' };
const post = { id:'original', userId:own ? 'member' : 'other', username:own ? 'member' : 'other', user:own ? 'Film fan' : 'Other fan',
 userUsername:own ? 'member' : 'other', userDisplayName:own ? 'Film fan' : 'Other fan', userAvatar:'/filmee-mark.svg',
 text:'Target post', movieId:'film', movieTitle:'A film', moviePoster:'/filmee-mark.svg', movieBackdrop:'/filmee-mark.svg', movieYear:'2026', rating:4,
 createdAt:'2026-10-01T00:00:00.000Z', likes:0, comments:0, reposts:1, repostedBy:['member'] };
const sentinel = { ...post, id:'keep', text:'Keep this original', userId:'member', username:'member', user:'Film fan',
 userUsername:'member', userDisplayName:'Film fan', reposts:0, repostedBy:[] };
let wrapper = { ...post, userId:legacy ? post.userId : 'member', originalAuthorId:post.userId, id:'original_member', isRetweet:true, originalId:'original', retweetedByUserId:legacy ? undefined : 'member',
 retweetedByUsername:'member', createdAt:'2026-10-02T00:00:00.000Z' };
const dialogListeners = new Set(), reviewListeners = new Set(), legacyDialogListeners = new Set(), legacyReviewListeners = new Set(), feedDialogListeners = new Set(), feedReviewListeners = new Set();
const clone = item => ({...item, repostedBy:[...item.repostedBy]});
let deleted = false;
const filler = Array.from({length:params.has('paged') ? 30 : params.has('scrolled') ? 12 : 0}, (_, index) => ({ ...sentinel, userId:'filler-' + index, username:'filler' + index, userUsername:'filler' + index,
 id:'filler-' + index, text:'Older community post ' + index, createdAt:'2026-10-03T00:' + String(59-index).padStart(2,'0') + ':00.000Z' }));
const profilePosts = () => [sentinel, ...(own && !deleted ? [post] : []), ...(!legacy && !deleted && wrapper ? [wrapper] : [])].map(clone);
const staleProfilePosts = profilePosts();
window.__publishStaleActivity = () => {
 dialogListeners.forEach(cb => cb(type === 'dialog' ? staleProfilePosts : []));
 reviewListeners.forEach(cb => cb(type === 'review' ? staleProfilePosts : []));
};
const legacyPosts = () => legacy && !deleted && wrapper ? [clone(wrapper)] : [];
const feedPosts = () => [...filler, sentinel, ...(!deleted && !params.has('sole') ? [post] : []), ...(!deleted && wrapper ? [wrapper] : [])].map(clone);
const livePosts = () => params.has('paged') ? feedPosts().slice(0,30) : feedPosts();
const feedWindow = () => ({ cursor:livePosts().at(-1) ?? null, hasMore:params.has('paged') });
const emit = () => {
 if (!params.has('lagActivity')) {
  dialogListeners.forEach(cb => cb(type === 'dialog' ? profilePosts() : []));
  reviewListeners.forEach(cb => cb(type === 'review' ? profilePosts() : []));
  legacyDialogListeners.forEach(cb => cb(type === 'dialog' ? legacyPosts() : []));
  legacyReviewListeners.forEach(cb => cb(type === 'review' ? legacyPosts() : []));
 }
 feedDialogListeners.forEach(cb => cb(type === 'dialog' ? livePosts() : [], type === 'dialog' ? feedWindow() : {cursor:null,hasMore:false}));
 feedReviewListeners.forEach(cb => cb(type === 'review' ? livePosts() : [], type === 'review' ? feedWindow() : {cursor:null,hasMore:false}));
};
const toggle = async (id, enabled) => {
 window.__repostWrites = (window.__repostWrites || 0) + 1;
 await new Promise(resolve => setTimeout(resolve, params.has('slowProfile') ? 2000 : params.has('slow') ? 450 : 40));
 if (window.__failUndo) { window.__failUndo = false; throw new Error('offline'); }
 window.__repostCompleted = (window.__repostCompleted || 0) + 1;
 post.repostedBy = enabled ? ['member'] : []; post.reposts = enabled ? 1 : 0;
 const changedAt = new Date().toISOString();
 wrapper = enabled ? { ...post, userId:'member', originalAuthorId:post.userId, id:'original_member', isRetweet:true, originalId:'original', retweetedByUserId:'member',
 retweetedByUsername:'member', createdAt:changedAt } : null;
 publishRepostActivity({ collection:type === 'dialog' ? 'dialogs' : 'reviews', userId:viewer.id, username:viewer.username,
 originalId:post.id, enabled, changedAt, repostedBy:post.repostedBy, repost:wrapper });
 emit();
};
export const mockDb = {
 currentUser:viewer, getMe:async () => viewer, getUser:async () => viewer, getUserByUsername:async () => viewer,
 getUserDialogs:async () => type === 'dialog' ? profilePosts() : [],
 subscribeToUserDialogs:(_id,_name,cb) => { dialogListeners.add(cb); cb(type === 'dialog' ? profilePosts() : []); return () => dialogListeners.delete(cb); },
 subscribeToUserReviews:(_id,cb) => { reviewListeners.add(cb); cb(type === 'review' ? profilePosts() : []); return () => reviewListeners.delete(cb); },
 subscribeToLegacyReposts:(collection,_id,_name,cb) => { const listeners = collection === 'dialogs' ? legacyDialogListeners : legacyReviewListeners;
   listeners.add(cb); cb(collection === (type === 'dialog' ? 'dialogs' : 'reviews') ? legacyPosts() : []); return () => listeners.delete(cb); },
 subscribeToDialogs:cb => { feedDialogListeners.add(cb); cb(type === 'dialog' ? livePosts() : [], type === 'dialog' ? feedWindow() : {cursor:null,hasMore:false}); return () => feedDialogListeners.delete(cb); },
 subscribeToReviews:cb => { feedReviewListeners.add(cb); cb(type === 'review' ? livePosts() : [], type === 'review' ? feedWindow() : {cursor:null,hasMore:false}); return () => feedReviewListeners.delete(cb); },
 getOlderFeedPage:async () => { window.__pageReads = (window.__pageReads || 0) + 1; const older = feedPosts().slice(30);
   return { dialogs:type === 'dialog' ? older : [], reviews:type === 'review' ? older : [], dialogCursor:null, reviewCursor:null,
     hasMoreDialogs:false, hasMoreReviews:false }; },
 toggleDialogRepost:toggle, toggleReviewRepost:toggle,
 deleteReview:async () => { window.__deleteWrites = (window.__deleteWrites || 0) + 1;
   if (window.__failDelete) { window.__failDelete = false; throw new Error('offline'); } deleted = true; emit(); },
 updateUser:async () => {}, getUserMovies:async () => [], subscribeToNotifications:(_id,cb) => { cb(0); return () => {}; },
 getBadgeEligibleReviewCount:async () => 1, getBadgeEligibleReviewCounts:async () => ({}),
 subscribeToUserStats:(_name,_id,cb) => { cb({dialogsCount:1,reviewsCount:1,watchedCount:0,watchlistCount:0,followersCount:0,isPartial:false}); return () => {}; },
 subscribeToFollowers:(_id,cb) => { cb(0,[],true); return () => {}; }, getUserMovieInterests:async () => [], getUserPredictions:async () => [],
 getComments:async () => [], getUserStats:async () => ({reviewsCount:1}), getReview:async () => ({...post}),
};
`;

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { configurable: true, value: true }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: dataModule }));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({ contentType:'application/javascript', body:
        `const viewer = { id:'member', username:'member', displayName:'Film fan', isProfileSetup:true, profileImageUrl:'/filmee-mark.svg', lastHomeOpenedAt:'2026-10-01T00:00:00.000Z' };
        export const authSessionService = { getCachedUser:() => viewer, subscribe:cb => {cb(viewer); return () => {}; } };` }));
    await page.route('**/api/tmdb*', route => route.fulfill({ json:{results:[],total_pages:1} }));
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
        await expect(cards.filter({ hasText:'Target post' }).getByRole('button', { name: 'Repost. 0 reposts' })).toBeEnabled();
        await page.getByRole('button', { name: 'Go to profile', exact: true }).click();
        await expect(cards).toHaveCount(own ? 2 : 1);
    });
}

for (const type of ['dialog', 'review']) {
    for (const own of [false, true]) {
        test(`${type} own=${own}: Profile Undo hides its copy before the write finishes`, async ({ page }) => {
            await page.goto(`/tests/e2e/fixtures/profile-reposts.html?type=${type}&own=${own}&slowProfile=1&lagActivity=1`);
            const cards = page.getByRole('article');
            const target = cards.filter({ hasText: 'Target post' });
            await expect(target).toHaveCount(own ? 2 : 1);
            await undo(target.last());
            await expect(target).toHaveCount(own ? 1 : 0, { timeout: 800 });
            expect(await page.evaluate(() => (window as any).__repostCompleted || 0)).toBe(0);
            await expect.poll(() => page.evaluate(() => (window as any).__repostCompleted || 0)).toBe(1);
            await page.evaluate(() => (window as any).__publishStaleActivity());
            await expect(target).toHaveCount(own ? 1 : 0);
        });
    }

    test(`${type}: Home Undo clears retained Activity before its subscription catches up`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/profile-reposts.html?type=${type}&own=false&lagActivity=1`);
        const cards = page.getByRole('article');
        await expect(cards.filter({ hasText: 'Target post' })).toHaveCount(1);
        await page.getByRole('button', { name: 'Go to feed', exact: true }).click();
        await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', '/home');
        const target = cards.filter({ hasText: 'Target post' });
        await undo(target);
        await expect(target.getByRole('button', { name: 'Repost. 0 reposts' })).toBeEnabled();
        await page.getByRole('button', { name: 'Go to profile', exact: true }).click();
        await expect(cards.filter({ hasText: 'Target post' })).toHaveCount(0, { timeout: 1_000 });
        await page.evaluate(() => (window as any).__publishStaleActivity());
        await expect(cards.filter({ hasText: 'Target post' })).toHaveCount(0);
    });

    test(`${type}: older author-owned repost appears in Activity and disappears after Undo`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/profile-reposts.html?type=${type}&legacy=1`);
        const cards = page.getByRole('article');
        await expect(cards).toHaveCount(2);
        const copy = cards.filter({ hasText: 'Target post' });
        await undo(copy);
        await expect(copy).toHaveCount(0);
        await expect(cards.filter({ hasText: 'Keep this original' })).toHaveCount(1);
    });
}

for (const type of ['dialog', 'review']) {
    test(`${type}: feed Undo/repost keeps a retained profile current over repeated navigation`, async ({ page, isMobile }) => {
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
            const x = bounds.x + bounds.width / 2;
            const y = bounds.y + bounds.height / 2;
            if (isMobile) {
                await page.touchscreen.tap(x, y);
                await page.touchscreen.tap(x, y);
            } else {
                await page.mouse.click(x, y);
                await page.mouse.click(x, y);
            }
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

    test(`${type}: Undo removes a paginated repost outside Home's live window and retained Activity`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/profile-reposts.html?type=${type}&own=false&sole=1&paged=1`);
        const cards = page.getByRole('article');
        await expect(cards).toHaveCount(2);
        await page.getByRole('button', { name:'Go to feed', exact:true }).click();
        await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', '/home');
        const target = cards.filter({ hasText:'Target post' });
        await expect.poll(async () => {
            await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
            return target.count();
        }).toBe(1);
        await target.scrollIntoViewIfNeeded();
        await undo(target);
        await expect(target).toHaveCount(0);
        await page.getByRole('button', { name:'Go to profile', exact:true }).click();
        await expect(cards).toHaveCount(1);
        await page.getByRole('button', { name:'Go to feed', exact:true }).click();
        await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', '/home');
        await expect(target).toHaveCount(0);
        await expect(cards.filter({ hasText:'Keep this original' })).toHaveCount(1);
        expect(await page.evaluate(() => (window as any).__pageReads)).toBe(1);
    });
}

test('failed profile Undo keeps its activity and retries successfully', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/profile-reposts.html?type=dialog&own=false&slowProfile=1');
    const cards = page.getByRole('article');
    await expect(cards).toHaveCount(2);
    await page.evaluate(() => { (window as any).__failUndo = true; });
    const target = cards.filter({ hasText: 'Target post' });
    await undo(target);
    await expect(target).toHaveCount(0, { timeout: 800 });
    await expect(page.getByRole('alert')).toContainText("Couldn't update repost");
    await expect(cards).toHaveCount(2);
    await undo(target);
    await expect(cards).toHaveCount(1);
});

for (const type of ['dialog', 'review']) {
    test(`${type}: Undo removes a sole repost from scrolled Home and retained Activity`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/profile-reposts.html?type=${type}&own=false&sole=1&scrolled=1`);
        const cards = page.getByRole('article');
        await expect(cards).toHaveCount(2);
        await page.getByRole('button', { name:'Go to feed', exact:true }).click();
        await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', '/home');
        const target = cards.filter({ hasText:'Target post' });
        await expect(target).toHaveCount(1);
        await target.scrollIntoViewIfNeeded();
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(240);
        await undo(target);
        await expect(target).toHaveCount(0);
        await expect(cards.filter({ hasText:'Keep this original' })).toHaveCount(1);
        await page.getByRole('button', { name:'Go to profile', exact:true }).click();
        await expect(cards).toHaveCount(1);
        await page.getByRole('button', { name:'Go to feed', exact:true }).click();
        await expect(target).toHaveCount(0);
        expect(await page.evaluate(() => (window as any).__repostWrites)).toBe(1);
    });
}

test('Home review deletion removes own original and own repost from retained Activity; failure allows retry', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/profile-reposts.html?type=review&own=true&scrolled=1');
    const cards = page.getByRole('article');
    await expect(cards).toHaveCount(3);
    await page.evaluate(() => { (window as any).__profileNode = document.getElementById('profile-name'); });
    await page.getByRole('button', { name:'Go to feed', exact:true }).click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', '/home');
    const target = cards.filter({ hasText:'Target post' });
    await expect(target).toHaveCount(1);
    await page.evaluate(() => { (window as any).__failDelete = true; });
    for (let attempt = 0; attempt < 2; attempt++) {
        await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', '/home');
        await expect(target).toHaveCount(1);
        await target.scrollIntoViewIfNeeded();
        await target.getByRole('button', { name:'More options', exact:true }).click();
        await page.getByRole('menuitem', { name:'Delete', exact:true }).click();
        await page.getByRole('dialog', { name:'Delete review?' }).getByRole('button', { name:'Delete', exact:true }).click();
        if (!attempt) {
            await expect(target).toHaveCount(1);
            await expect(page.getByRole('alert').filter({ hasText:'Couldn’t delete this review.' })).toBeVisible();
            await page.getByRole('button', { name:'Go to profile', exact:true }).click();
            await expect(cards).toHaveCount(3);
            await page.getByRole('button', { name:'Go to feed', exact:true }).click();
        }
    }
    await expect(target).toHaveCount(0);
    await page.getByRole('button', { name:'Go to profile', exact:true }).click();
    await expect(cards).toHaveCount(1);
    expect(await page.evaluate(() => (window as any).__profileNode === document.getElementById('profile-name'))).toBe(true);
    await expect(cards.filter({ hasText:'Keep this original' })).toHaveCount(1);
    expect(await page.evaluate(() => (window as any).__deleteWrites)).toBe(2);
});
