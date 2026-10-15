import { expect, test } from '@playwright/test';

const owner = 'fsvk8oEyojbDkvSWdM68LdNUGvA3';
const account = { id: owner, username: 'teamfilmee', displayName: 'Team Filmee', isProfileSetup: true, profileImageUrl: '/missing-avatar.png', lastHomeOpenedAt: '2026-10-03T00:00:00Z' };
const rows = Array.from({ length: 4 }, (_, index) => ({ rank: index + 1, userId: index === 1 ? owner : `member-${index}`, username: index === 1 ? 'teamfilmee' : `filmfan${index}`, displayName: index === 2 ? 'A very long cinephile display name which should fit safely' : index === 1 ? 'Team Filmee' : `Film fan ${index + 1}`, avatar: '/missing-avatar.png', reviewId: `review-${index}`, reviews: 10 - index * 2, pendingReviews: 0, points: 100 - index * 20 }));
const standings = { contestId: 'ramayana-raffle-2026', startsAt: '2026-11-04T05:00:00.000Z', endsAt: '2026-12-01T05:00:00.000Z', state: 'live', updatedAt: '2026-11-03T06:00:00Z', participants: 4, approvedParticipants: 4, entries: rows, member: rows[1] };
const queue = { total: 1, pending: 1, updatedAt: standings.updatedAt, reviews: [{ id: 'review-one', userId: 'member-0', displayName: 'Film fan 1', username: 'filmfan0', movieTitle: 'Ramayana', publishedAt: '2026-11-04T12:00:00Z', contentHash: 'a'.repeat(64), approved: false, socialPostUrl: null }] };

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
    await page.route('**/services/raffleDrawService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const fetchRaffleDraw = async () => JSON.parse(localStorage.getItem('fixture-draw') || 'null');
        export const drawRaffle = async () => {
          if (window.__failDraw) throw new Error('offline');
          const pool = ${JSON.stringify(rows)};
          const draw = JSON.parse(localStorage.getItem('fixture-draw') || 'null') || { winnerId: pool[0].userId, winnerName: pool[0].displayName, winnerUsername: pool[0].username, poolSize: pool.length };
          localStorage.setItem('fixture-draw', JSON.stringify(draw));
          window.__drawCalls = (window.__drawCalls || 0) + 1;
          return { draw, pool };
        };` }));
    await page.route('**/api/leaderboard*', route => route.fulfill({ json: standings }));
});

for (const width of [320, 390, 1440]) test(`names and voucher rules fit at ${width}px without reviews or rankings`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/tests/e2e/fixtures/leaderboard.html');
    const list = page.getByRole('list', { name: 'Approved participants' });
    await expect(list.getByRole('listitem')).toHaveCount(4);
    await expect(page.getByRole('heading', { name: '₹800 BookMyShow voucher' })).toBeVisible();
    await expect(list).toContainText('You');
    await expect(list).not.toContainText('pts');
    await expect(page.getByText('4 participants · 4 verified')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(`raffle-${width}.png`), fullPage: true });
    await list.getByRole('link').first().click();
    await expect(page.getByRole('heading', { name: 'Member profile' })).toBeVisible();
});

test('approved names remain searchable beyond the first page', async ({ page }) => {
    const entries = Array.from({ length: 155 }, (_, i) => ({ ...rows[0], userId: `p${i}`, username: `person${i}`, displayName: `Person ${i}`, reviews: 1 }));
    await page.route('**/api/leaderboard*', route => route.fulfill({ json: { ...standings, entries, participants: 155, approvedParticipants: 155 } }));
    await page.goto('/tests/e2e/fixtures/leaderboard.html');
    await expect(page.getByRole('list', { name: 'Approved participants' }).getByRole('listitem')).toHaveCount(50);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText('Person 50', { exact: true })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Find a participant' }).fill('person154');
    await expect(page.getByText('Person 154', { exact: true })).toBeVisible();
    await expect(page.getByText('Verified · 1 entry', { exact: true })).toBeVisible();
});

test('prelaunch rules use November 4–30 EST and no leaderboard positions', async ({ page }) => {
    await page.route('**/api/leaderboard*', route => route.fulfill({ json: { ...standings, state: 'upcoming', entries: [], participants: 0, approvedParticipants: 0 } }));
    await page.goto('/tests/e2e/fixtures/leaderboard.html');
    await expect(page.getByText('Entries open November 4', { exact: true })).toBeVisible();
    await page.getByText('Raffle rules', { exact: true }).click();
    await expect(page.getByText(/Every approved participant has an equal chance/)).toBeVisible();
    await expect(page.getByText(/More reviews or points do not improve your odds/)).toBeVisible();
    await expect(page.getByText(/₹800 BookMyShow voucher/).first()).toBeVisible();
});

test('failed reads retry and retain the last participant list', async ({ page }) => {
    let failing = true;
    await page.route('**/api/leaderboard*', route => failing ? route.fulfill({ status: 503, json: { error: 'Unavailable' } }) : route.fulfill({ json: standings }));
    await page.goto('/tests/e2e/fixtures/leaderboard.html');
    await expect(page.getByRole('alert')).toContainText('Participants could not be loaded');
    failing = false;
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Approved participants' }).getByRole('listitem')).toHaveCount(4);
    failing = true;
    await page.getByRole('button', { name: 'Refresh participants' }).click();
    await expect(page.getByRole('alert')).toContainText('last loaded participants');
    await expect(page.getByRole('list', { name: 'Approved participants' }).getByRole('listitem')).toHaveCount(4);
});

test('Home trophy opens the raffle at narrow phone width', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/tests/e2e/fixtures/leaderboard.html?page=home');
    const skip = page.getByRole('button', { name: 'Skip app tour' }); if (await skip.isVisible()) await skip.click();
    const trophy = page.getByRole('button', { name: 'Open Ramayana raffle', exact: true });
    await expect(trophy).toBeVisible(); expect((await trophy.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await trophy.click(); await expect(page.getByRole('heading', { name: 'Approved participants' })).toBeVisible();
});

test('team profile three-dot Approval requires all X checks', async ({ page }, testInfo) => {
    await page.goto('/tests/e2e/fixtures/leaderboard.html?page=profile');
    await page.getByRole('button', { name: 'More profile actions' }).click();
    await page.getByRole('menuitem', { name: 'Approval', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Ramayana approvals' })).toBeVisible();
    const approve = page.getByRole('button', { name: 'Verify entry · 10 points' });
    await expect(approve).toBeDisabled();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await page.getByLabel('Member’s public X post link').fill('https://twitter.com/filmfan/status/1234567890?s=20');
    await expect(page.getByLabel('Member’s public X post link')).toHaveValue('https://twitter.com/filmfan/status/1234567890?s=20');
    const checks = page.locator('.approval-review').getByRole('checkbox');
    await checks.nth(0).check(); await checks.nth(1).check(); await expect(approve).toBeDisabled();
    await checks.nth(2).check();
    await expect(page.getByLabel('Member’s public X post link')).toHaveValue('https://twitter.com/filmfan/status/1234567890?s=20');
    await expect(approve).toBeEnabled();
    await page.screenshot({ path: testInfo.outputPath('team-approvals.png'), fullPage: true });
    await approve.click(); await expect(page.getByText('Verified · 1 entry', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => (window as any).__approvalCalls[0].url)).toBe('https://x.com/filmfan/status/1234567890');
    await page.getByRole('button', { name: 'Revoke verification' }).click();
    await expect(page.locator('.approval-label')).toHaveText('Awaiting verification');
});

test('former owner and a team handle impostor cannot approve', async ({ page }) => {
    for (const id of ['5kvpp31VZISnXojZQRFwzbcZvtp2', 'impostor']) {
        await page.route('**/services/authSessionService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `const account = ${JSON.stringify({ ...account, id })}; export const authSessionService = { getCachedUser: () => account, subscribe: cb => { cb(account); return () => {}; } };` }));
        await page.goto('/tests/e2e/fixtures/leaderboard.html?page=approval');
        await expect(page.getByRole('heading', { name: 'Approval is only available to the contest owner.' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Verify entry · 10 points' })).toHaveCount(0);
    }
});

test('wheel blocks early drawing, saves one winner and keeps it on refresh', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-30T23:59:00-05:00') });
    await page.goto('/tests/e2e/fixtures/leaderboard.html?page=approval');
    await expect(page.getByRole('img', { name: 'Raffle wheel with 4 equal entries' })).toBeVisible();
    await page.getByLabel(/I have finished checking the X steps/).check();
    const spin = page.getByRole('button', { name: 'Spin for one winner' }); await expect(spin).toBeDisabled();
    await page.clock.setSystemTime(new Date('2026-12-01T00:01:00-05:00')); await page.clock.runFor(30_001);
    await expect(spin).toBeEnabled(); await spin.click();
    await page.clock.runFor(5200);
    await expect(page.locator('.raffle-winner')).toContainText('Film fan 1');
    expect(await page.evaluate(() => (window as any).__drawCalls)).toBe(1);
    await page.reload(); await expect(page.locator('.raffle-winner')).toContainText('Film fan 1');
    await expect(page.getByRole('button', { name: 'Spin for one winner' })).toHaveCount(0);
});

test('failed draw does not announce a winner and requires refresh', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-01T12:00:00-05:00') });
    await page.goto('/tests/e2e/fixtures/leaderboard.html?page=approval');
    await page.getByLabel(/I have finished checking the X steps/).check(); await page.evaluate(() => { (window as any).__failDraw = true; });
    await page.getByRole('button', { name: 'Spin for one winner' }).click();
    await expect(page.getByRole('alert')).toContainText('unconfirmed');
    await expect(page.locator('.raffle-winner')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Spin for one winner' })).toBeDisabled();
});

test('Ramayana sharing shows X tag/link intent and Filmee team handoff', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/leaderboard.html?page=home');
    const skip = page.getByRole('button', { name: 'Skip app tour' }); if (await skip.isVisible()) await skip.click();
    await expect(page.getByRole('button', { name: 'Open Ramayana raffle' })).toBeVisible();
    await page.evaluate(({ owner }) => window.dispatchEvent(new CustomEvent('filmee:review-posted', { detail: {
        id: 'posted-review', userId: owner, userDisplayName: 'Team Filmee', userUsername: 'teamfilmee', movieId: '656908', movieTitle: 'Ramayana', moviePoster: '', text: 'A great film', rating: 4,
        createdAt: new Date().toISOString(), likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
    } })), { owner });
    const prompt = page.getByRole('complementary', { name: 'Share your published review' }); await expect(prompt).toBeVisible();
    await prompt.getByRole('button', { name: 'Share review', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Share review' });
    await expect(dialog.getByRole('link', { name: '@teamfilmee on Filmee' })).toHaveAttribute('href', '/profile/teamfilmee');
    const intent = await dialog.getByRole('link', { name: 'Write X post with review link' }).getAttribute('href');
    expect(new URL(intent!).searchParams.get('text')).toContain('@filmeeweb');
    expect(new URL(intent!).searchParams.get('url')).toContain('/review/posted-review');
});


test('20 dummy approvals populate only approved trophy names and unlock a repeatable preview draw', async ({ page }) => {
    test.setTimeout(60_000);
    await page.unroute('**/services/leaderboardApprovalService.ts*');
    await page.unroute('**/services/raffleDrawService.ts*');
    await page.goto('/leaderboard/approval?raffleDemo=1');
    await expect(page.getByText('20 pending · 20 qualifying reviews')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve test entry' })).toHaveCount(20);
    const spin = page.getByRole('button', { name: 'Spin for one winner' });
    await expect(spin).toBeDisabled();
    for (let count = 0; count < 20; count++) {
        await page.getByRole('button', { name: 'Approve test entry' }).first().click();
        await expect(page.getByRole('button', { name: 'Approve test entry' })).toHaveCount(19 - count);
        if (count === 0) {
            await page.getByRole('complementary', { name: 'Preview test' }).getByRole('link', { name: 'Trophy list' }).click();
            await expect(page.getByRole('list', { name: 'Approved participants' }).getByRole('listitem')).toHaveCount(1);
            await page.getByRole('complementary', { name: 'Preview test' }).getByRole('link', { name: 'Test approvals' }).click();
        }
    }
    await expect(page.getByText('0 pending · 20 qualifying reviews')).toBeVisible();
    await page.getByRole('complementary', { name: 'Preview test' }).getByRole('link', { name: 'Trophy list' }).click();
    await expect(page.getByRole('list', { name: 'Approved participants' }).getByRole('listitem')).toHaveCount(20);
    await page.getByRole('complementary', { name: 'Preview test' }).getByRole('link', { name: 'Test approvals' }).click();
    await page.getByLabel(/I have finished checking the X steps/).check();
    await expect(spin).toBeEnabled(); await spin.click();
    await expect(page.locator('.raffle-winner')).toContainText('Test winner', { timeout: 10_000 });
    const name = await page.locator('.raffle-winner strong').innerText();
    await page.reload(); await expect(page.locator('.raffle-winner strong')).toHaveText(name);
    await page.getByRole('button', { name: 'Reset test', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Approve test entry' })).toHaveCount(20);
    await expect(page.locator('.raffle-winner')).toHaveCount(0);
});
