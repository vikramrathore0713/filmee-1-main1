import { expect, test } from '@playwright/test';

function profileData(view: string, longName: boolean) {
    return `
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
const subject = {
  id: 'profile-member', username: 'avery',
  displayName: ${JSON.stringify(longName ? 'An exceptionally long cinephile display name that needs to wrap' : 'Avery Stone')},
  bio: ${JSON.stringify('Good films. Great conversations.\nScience fiction, thrillers, and a little movie magic.')},
  isProfileSetup: true, profileImageUrl: '/filmee-mark.svg',
  instagramUrl: 'https://instagram.com/example',
  profileCover: { imageUrl: '/old-profile-cover.jpg', title: 'Old cover', movieId: '1', mediaType: 'movie' },
};
const viewer = ${view === 'guest' ? 'null' : view === 'own' ? 'subject' : "{ ...subject, id: 'viewer', username: 'viewer' }"};
const review = {
  id: 'review-1', userId: subject.id, userDisplayName: subject.displayName,
  userUsername: subject.username, userAvatar: subject.profileImageUrl,
  movieId: '1', movieTitle: 'Interstellar', movieYear: '2014',
  moviePoster: '/filmee-mark.svg', text: 'The kind of film that stays with you. Worth every minute.',
  createdAt: '2026-09-29T12:00:00.000Z', rating: 4, likes: 2, comments: 0, reposts: 0,
};
export const mockDb = {
  currentUser: viewer,
  getMe: async () => viewer,
  getUserByUsername: async () => subject,
  subscribeToUserDialogs: (_id, _username, callback) => { window.__profileLoads = (window.__profileLoads || 0) + 1; callback([]); return () => {}; },
  getUserStats: async () => ({ dialogsCount: 0, reviewsCount: 1, watchedCount: 12, watchlistCount: 4, followersCount: 18, isPartial: false }),
  subscribeToUserStats: (_username, _id, callback) => {
    const delayed = new URLSearchParams(location.search).has('delayed');
    if (!delayed) {
      callback({ dialogsCount: 0, reviewsCount: 1, watchedCount: 12, watchlistCount: 4, followersCount: 18, isPartial: false });
      return () => {};
    }
    callback({ dialogsCount: null, reviewsCount: 8, watchedCount: null, watchlistCount: null, followersCount: 18, isPartial: true });
    const timer = setTimeout(() => callback({ dialogsCount: 0, reviewsCount: 40, watchedCount: 40, watchlistCount: 4, followersCount: 18, isPartial: false }), 1200);
    return () => clearTimeout(timer);
  },
  getBadgeEligibleReviewCount: async () => 1,
  subscribeToUserReviews: (_id, callback) => { callback([review]); return () => {}; },
  subscribeToFollowers: (_id, callback) => {
    callback(18, Array.from({ length: 18 }, (_, i) => ({ id: 'follower-' + i, username: 'follower' + i, displayName: 'Movie friend ' + (i + 1), profileImageUrl: '/filmee-mark.svg' })), true);
    return () => {};
  },
  getUserMoviesByUserId: async (_id, type) => type === 'watchlist' ? [] : [{ id: 'watched-1', movieId: '1', movie: { id: '1', title: 'Interstellar', year: '2014', poster: '/filmee-mark.svg', media_type: 'movie' } }],
  subscribeToUserMovies: (_id, type, callback) => { if (!window.__libraryPending) callback(type === 'watchlist' ? [] : [{ id: 'watched-1', movieId: '1', movie: { id: '1', title: 'Interstellar', year: '2014', poster: '/filmee-mark.svg', media_type: 'movie' } }]); return () => {}; },
  getUserPredictions: async () => [],
  isFollowing: async () => false,
  followUser: async () => {},
  unfollowUser: async () => {},
  isUsernameTaken: async () => false,
};
`;
}

test.beforeEach(async ({ page }) => {
    await page.route('**/mockDb.ts*', (route) => {
        const params = new URL(page.url()).searchParams;
        return route.fulfill({ contentType: 'application/javascript', body: profileData(params.get('view') || 'own', params.has('long')) });
    });
    await page.route('https://**/*', (route) => route.abort());
});

for (const width of [320, 390, 1440]) {
    test(`profile without a cover fits ${width}px and keeps its actions usable`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('/tests/e2e/fixtures/profile.html');
        await expect(page.getByRole('heading', { name: 'Avery Stone', exact: true })).toBeVisible();
        const fonts = await page.evaluate(() => ({
            name: getComputedStyle(document.getElementById('profile-name')!).fontFamily,
            body: getComputedStyle(document.body).fontFamily,
        }));
        expect(fonts.name).toBe(fonts.body);
        await expect(page.getByRole('button', { name: 'Watched, 12', exact: true })).toBeVisible();
        await expect(page.locator('img[src="/old-profile-cover.jpg"]')).toHaveCount(0);
        const summary = page.getByRole('region', { name: 'Avery Stone' });
        const avatar = summary.getByRole('img', { name: 'Avery Stone' });
        expect((await avatar.boundingBox())!.y).toBeLessThan(60);
        const edit = summary.getByRole('button', { name: 'Edit profile' });
        const editBox = await edit.boundingBox();
        expect(editBox!.height).toBeGreaterThanOrEqual(44);
        expect(editBox!.width).toBeGreaterThan(200);
        const metrics = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: innerWidth }));
        expect(metrics.content).toBeLessThanOrEqual(metrics.viewport + 1);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: test.info().outputPath('profile.png') });

        await summary.getByRole('button', { name: 'More profile actions' }).click();
        await expect(page.getByRole('menuitem', { name: 'Change cover' })).toHaveCount(0);
        await expect(page.getByRole('menuitem', { name: 'Change photo' })).toBeVisible();
        await summary.getByRole('button', { name: 'More profile actions' }).click();
        await edit.click();
        await expect(page.getByRole('dialog', { name: 'Edit profile settings' })).toHaveCount(1);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog', { name: 'Edit profile settings' })).toHaveCount(0);
        await summary.getByRole('button', { name: 'Followers, 18' }).click();
        await expect(page.getByRole('heading', { name: 'Followers', exact: true })).toBeVisible();
        await page.keyboard.press('Escape');
        await summary.getByRole('button', { name: 'Watched, 12', exact: true }).click();
        await expect(page.getByRole('tab', { name: 'Watched, 12' })).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByRole('button', { name: 'Open Interstellar' })).toBeVisible();
        await page.getByRole('tab', { name: 'Watchlist, 4' }).click();
        await expect(page.getByRole('tab', { name: 'Watchlist, 4' })).toHaveAttribute('aria-selected', 'true');
    });
}

test('a long profile name wraps on a small phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/tests/e2e/fixtures/profile.html?long=1');
    await expect(page.getByRole('heading', { name: 'An exceptionally long cinephile display name that needs to wrap' })).toBeVisible();
    const metrics = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: innerWidth }));
    expect(metrics.content).toBeLessThanOrEqual(metrics.viewport + 1);
    await expect(page.getByRole('button', { name: 'Edit profile', exact: true })).toBeVisible();
});

test('a cached profile library paints fully visible on its first frame while the subscription is pending', async ({page}) => {
    await page.goto('/tests/e2e/fixtures/profile.html');
    await page.getByRole('tab', {name:'Watched, 12'}).click();
    await expect(page.getByRole('button', {name:'Open Interstellar'})).toBeVisible();
    await page.evaluate(() => {
        const win = window as any;
        win.__libraryPending = true;
        win.__libraryPanel = document.querySelector('[role="tabpanel"]');
    });
    await page.getByRole('tab', {name:'Watchlist, 4'}).click();
    await page.evaluate(() => {
        const win = window as any;
        win.__libraryFirstPaint = null;
        const observer = new MutationObserver(() => {
            const card = document.querySelector<HTMLElement>('[aria-label="Open Interstellar"]');
            if (!card) return;
            win.__libraryFirstPaint = {opacity:getComputedStyle(card).opacity, transform:getComputedStyle(card).transform,
                samePanel:win.__libraryPanel === document.querySelector('[role="tabpanel"]')};
            observer.disconnect();
        });
        observer.observe(document.querySelector('[role="tabpanel"]')!, {childList:true, subtree:true});
    });
    await page.getByRole('tab', {name:'Watched, 12'}).click();
    await expect(page.getByRole('button', {name:'Open Interstellar'})).toBeVisible();
    await expect(page.getByRole('status', {name:'Loading your movie library'})).toHaveCount(0);
    const paint = await page.evaluate(() => (window as any).__libraryFirstPaint);
    expect(paint).toEqual({opacity:'1', transform:'none', samePanel:true});
    await test.info().attach('cached-library-first-paint.json', {body:JSON.stringify(paint), contentType:'application/json'});
});

test('another member can still follow and open CineMatch', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/tests/e2e/fixtures/profile.html?view=visitor');
    await page.getByRole('button', { name: 'Follow this member' }).click();
    await expect(page.getByRole('button', { name: 'Unfollow this member' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Open locked CineMatch details' }).click();
    await expect(page.getByRole('heading', { name: /Cine ?Match/i }).first()).toBeVisible();
});

test('a guest sees the public profile without editing controls', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/tests/e2e/fixtures/profile.html?view=guest');
    await expect(page.getByRole('heading', { name: 'Avery Stone', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit profile', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Follow this member' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
});


for (const standalone of [false, true]) {
    test(`profile totals recover without navigation in ${standalone ? 'standalone PWA' : 'mobile web'}`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        if (standalone) {
            await page.addInitScript(() => {
                const matchMedia = window.matchMedia.bind(window);
                window.matchMedia = query => {
                    const result = matchMedia(query);
                    if (query === '(display-mode: standalone)') Object.defineProperty(result, 'matches', { value: true });
                    return result;
                };
            });
        }
        await page.goto('/tests/e2e/fixtures/profile.html?delayed=1');
        await expect(page.getByRole('heading', { name: 'Avery Stone', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Posts, 40', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Watched, 40', exact: true })).toBeVisible();
        const loadsBefore = await page.evaluate(() => (window as Window & { __profileLoads?: number }).__profileLoads);
        await page.getByRole('button', { name: 'Watched, 40', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Open Interstellar' })).toBeVisible();
        await page.getByRole('tab', { name: 'Watchlist, 4' }).click();
        expect(await page.evaluate(() => (window as Window & { __profileLoads?: number }).__profileLoads)).toBe(loadsBefore);
    });
}
