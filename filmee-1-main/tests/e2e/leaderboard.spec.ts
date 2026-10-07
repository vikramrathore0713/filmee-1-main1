import { expect, test } from '@playwright/test';

const owner = '5kvpp31VZISnXojZQRFwzbcZvtp2';
const account = { id: owner, username: 'iamharryghai', displayName: 'Harry Ghai', isProfileSetup: true, profileImageUrl: '/missing-avatar.png', lastHomeOpenedAt: '2026-10-03T00:00:00Z' };
const rows = Array.from({ length: 4 }, (_, index) => ({ rank: index + 1, userId: index === 1 ? owner : `member-${index}`, username: index === 1 ? 'iamharryghai' : `filmfan${index}`, displayName: index === 2 ? 'A very long cinephile display name which should fit safely' : index === 1 ? 'Harry Ghai' : `Film fan ${index + 1}`, avatar: '/missing-avatar.png', reviews: 10 - index * 2, pendingReviews: 0, points: 100 - index * 20 }));
const standings = { contestId: 'launch-2026', startsAt: '2026-10-30T18:30:00.000Z', endsAt: '2026-12-10T18:30:00.000Z', state: 'live', updatedAt: '2026-11-03T06:00:00Z', participants: 4, entries: rows, member: rows[1] };
const queue = { total: 1, pending: 1, updatedAt: standings.updatedAt, reviews: [{ id: 'review-one', userId: 'member-0', displayName: 'Film fan 1', username: 'filmfan0', movieTitle: 'King', publishedAt: '2026-11-01T12:00:00Z', contentHash: 'a'.repeat(64), approved: false, socialPostUrl: null }] };

test.beforeEach(async ({ page }) => {
    await page.addInitScript(({ owner }) => localStorage.setItem(`filmee:pwa-install-help-acknowledged:${owner}`, 'true'), { owner });
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { results: [], total_pages: 1 } }));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `const account = ${JSON.stringify(account)};
        export const authSessionService = { getCachedUser: () => account, subscribe: callback => { callback(account); return () => {}; } };` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg'; export const TMDB_API = '/api/tmdb'; export const TMDB_IMAGE_BASE = '/images'; export const TMDB_BACKDROP_BASE = '/images';
        const account = ${JSON.stringify(account)};
        export const mockDb = {
          currentUser: account, getMe: async () => account, updateUser: async () => {}, getUserByUsername: async () => account,
          getUserMovies: async () => [], subscribeToUnreadNotificationCount: (_id, cb) => { cb(0); return () => {}; },
          subscribeToDialogs: cb => { cb([]); return () => {}; }, subscribeToReviews: cb => { cb([]); return () => {}; }, getBadgeEligibleReviewCounts: async () => ({}),
          subscribeToUserDialogs: (_id, _username, callback) => { callback([]); return () => {}; }, getBadgeEligibleReviewCount: async () => 0, getUserMoviesByUserId: async () => [],
          subscribeToUserReviews: (_id, cb) => { cb([]); return () => {}; }, subscribeToUserMovies: (_id, _type, cb) => { cb([]); return () => {}; },
          getUserPredictions: async () => [], getUserStats: async () => ({ dialogsCount: 0, reviewsCount: 0, watchedCount: 0, watchlistCount: 0, followersCount: 0, isPartial: false }),
          subscribeToUserStats: (_name, _id, cb) => { cb({ dialogsCount: 0, reviewsCount: 0, watchedCount: 0, watchlistCount: 0, followersCount: 0, isPartial: false }); return () => {}; },
          subscribeToFollowers: (_id, cb) => { cb(0, [], true); return () => {}; },
        };` }));
    await page.route('**/services/leaderboardApprovalService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const fetchLeaderboardApprovalQueue = async () => (${JSON.stringify(queue)});
        export const setLeaderboardReviewApproval = async (review, url) => {
          if (window.__failApproval) throw new Error('network');
          window.__approvalCalls = [...(window.__approvalCalls || []), { id: review.id, url }];
        };` }));
    await page.route('**/api/leaderboard*', route => route.fulfill({ json: standings }));
});

for (const width of [320, 390, 1440]) test(`top 10 shows four members and six empty places at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/tests/e2e/fixtures/leaderboard.html');
    const board = page.getByRole('list', { name: 'Top 10 members' });
    await expect(board.getByRole('listitem')).toHaveCount(10);
    await expect(board.locator('.leaderboard-row-empty')).toHaveCount(6);
    await expect(page.getByRole('heading', { name: 'Two free movie tickets.' })).toBeVisible();
    await expect(board.locator('[data-rank="2"]')).toContainText('You');
    await expect(page.locator('.leaderboard-leader-score')).toContainText('100');
    await expect(page.locator('.leaderboard-leader .leaderboard-avatar img')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(`leaderboard-${width}.png`), fullPage: true });
    await board.locator('[data-rank="3"] a').click();
    await expect(page.getByRole('heading', { name: 'Member profile' })).toBeVisible();
});

test('prelaunch has ten open places and a review-only explanation', async ({ page }) => {
    await page.route('**/api/leaderboard*', route => route.fulfill({ json: { ...standings, state: 'upcoming', entries: [], participants: 0, member: { ...rows[1], points: 0, reviews: 0 } } }));
    await page.goto('/tests/e2e/fixtures/leaderboard.html');
    await expect(page.locator('.leaderboard-row-empty')).toHaveCount(10);
    await expect(page.getByText('The race begins October 31')).toBeVisible();
    await page.getByText('How the leaderboard works', { exact: true }).click();
    await expect(page.getByText(/Each review earns 10 points/)).toBeVisible();
    await expect(page.locator('.leaderboard-scoring')).not.toContainText('Dialog');
    await page.getByRole('link', { name: 'Write your next review' }).click();
    await expect(page.getByRole('searchbox', { name: 'Search for a movie or series to review' })).toBeVisible();
});

test('a failed initial load can retry, and failed refresh keeps the loaded standings', async ({ page }) => {
    let count = 0;
    await page.route('**/api/leaderboard*', route => { count++; return count === 2 ? route.fulfill({ json: standings }) : route.fulfill({ status: 503, json: { error: 'Unavailable' } }); });
    await page.goto('/tests/e2e/fixtures/leaderboard.html');
    await expect(page.getByRole('alert')).toContainText('Rankings could not be loaded');
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.locator('.leaderboard-row')).toHaveCount(10);
    await page.getByRole('button', { name: 'Refresh leaderboard' }).click();
    await expect(page.getByRole('alert')).toContainText('last loaded standings');
    await expect(page.locator('.leaderboard-row')).toHaveCount(10);
});

test('Home trophy is beside Experience, fits a narrow phone and opens the leaderboard', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/tests/e2e/fixtures/leaderboard.html?page=home');
    const skip = page.getByRole('button', { name: 'Skip app tour' }); if (await skip.isVisible()) await skip.click();
    const trophy = page.getByRole('button', { name: 'Open leaderboard', exact: true });
    const experience = page.getByRole('button', { name: 'Open this week’s theatrical Experience guide' });
    await expect(trophy).toBeVisible();
    const tb = (await trophy.boundingBox())!, eb = (await experience.boundingBox())!;
    expect(tb.width).toBeGreaterThanOrEqual(44); expect(eb.x - tb.x - tb.width).toBeCloseTo(8, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.getByRole('button', { name: 'Search titles or people' }).click();
    await expect(page.getByRole('combobox')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.getByRole('button', { name: 'Close search' }).click();
    await trophy.click();
    await expect(page.getByRole('list', { name: 'Top 10 members' }).getByRole('listitem')).toHaveCount(10);
    await page.getByRole('button', { name: 'Back to Home' }).click();
    await expect(trophy).toBeVisible();
});

test('owner profile menu opens Approval and verification is required before awarding points', async ({ page }, testInfo) => {
    await page.goto('/tests/e2e/fixtures/leaderboard.html?page=profile');
    await page.getByRole('button', { name: 'More profile actions' }).click();
    await page.getByRole('menuitem', { name: 'Approval', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Review approvals', exact: true })).toBeVisible();
    const approve = page.getByRole('button', { name: 'Approve 10 points' });
    await expect(approve).toBeDisabled();
    await page.getByLabel('Twitter post link from the member’s DM').fill('https://evil.com/filmfan/status/123');
    await expect(approve).toBeDisabled();
    await page.getByLabel('Twitter post link from the member’s DM').fill('https://twitter.com/filmfan/status/1234567890?s=20');
    await expect(approve).toBeDisabled();
    await page.getByRole('checkbox').check();
    await page.screenshot({ path: testInfo.outputPath('approval.png'), fullPage: true });
    await approve.click();
    await expect(page.getByText('Approved · 10 pts')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__approvalCalls[0].url)).toBe('https://x.com/filmfan/status/1234567890');
    await page.getByRole('button', { name: 'Revoke points' }).click();
    await expect(page.getByText('Pending · 0 pts')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__approvalCalls)).toHaveLength(2);
});

test('approval failure stays pending and an account impersonating the username cannot open approval', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/leaderboard.html?page=approval');
    await page.getByLabel('Twitter post link from the member’s DM').fill('https://x.com/filmfan/status/12345');
    await page.getByRole('checkbox').check();
    await page.evaluate(() => { (window as any).__failApproval = true; });
    await page.getByRole('button', { name: 'Approve 10 points' }).click();
    await expect(page.getByRole('alert')).toContainText('could not be saved');
    await expect(page.getByText('Pending · 0 pts')).toBeVisible();
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `const account = ${JSON.stringify({ ...account, id: 'impostor' })}; export const authSessionService = { getCachedUser: () => account, subscribe: cb => { cb(account); return () => {}; } };` }));
    await page.goto('/tests/e2e/fixtures/leaderboard.html?page=approval');
    await expect(page.getByRole('heading', { name: 'Approval is only available to the contest owner.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve 10 points' })).toHaveCount(0);
});

test('a published review offers the share sheet and confirmation instructions without leaving Home', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/leaderboard.html?page=home');
    const skip = page.getByRole('button', { name: 'Skip app tour' }); if (await skip.isVisible()) await skip.click();
    await expect(page.getByRole('button', { name: 'Open leaderboard' })).toBeVisible();
    await page.evaluate(({ owner }) => window.dispatchEvent(new CustomEvent('filmee:review-posted', { detail: {
        id: 'posted-review', userId: owner, userDisplayName: 'Harry Ghai', userUsername: 'iamharryghai',
        movieId: '1', movieTitle: 'King', moviePoster: '', text: 'A great film', rating: 4,
        createdAt: new Date().toISOString(), likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
    } })), { owner });
    const prompt = page.getByRole('complementary', { name: 'Share your published review' });
    await expect(prompt).toBeVisible();
    await prompt.getByRole('button', { name: 'Share review', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Share review' }).getByRole('heading', { name: 'Share this review' })).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('link', { name: '@iamharryghai' })).toHaveAttribute('href', 'https://x.com/iamharryghai');
    await page.getByRole('button', { name: 'Close share options' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(/\/home$/);
});
