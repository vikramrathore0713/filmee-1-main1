import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ timeout: 60_000 });

const account = {
    id: 'delete-member', username: 'filmfan', displayName: 'Film fan',
    isProfileSetup: true, profileImageUrl: '/filmee-mark.svg', lastHomeOpenedAt: '2026-10-01T00:00:00.000Z',
};

const review = (page: Page, number: number) => page.getByRole('article').filter({ hasText: `Review number ${number}.` });

async function confirmDelete(page: Page, number: number, screenshotPath?: string) {
    const trigger = review(page, number).getByRole('button', { name: 'More options', exact: true });
    await trigger.scrollIntoViewIfNeeded();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    if (screenshotPath) await page.screenshot({ path: screenshotPath });
    await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
    await page.getByRole('dialog', { name: 'Delete review?' }).getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Delete review?' })).toHaveCount(0);
}

async function fixture(page: Page, command: string) {
    await page.evaluate(command => (window as any).__homeDeletionFixture[command](), command);
}

test.beforeEach(async ({ page }, testInfo) => {
    await page.addInitScript(orphanPages => { (window as any).__orphanPages = orphanPages; }, testInfo.title.includes('raw orphan'));
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'platform', { configurable: true, value: 'iPhone' });
        Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' });
        Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 });
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    });
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { results: [], total_pages: 1 } }));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `const account = ${JSON.stringify(account)};
        export const authSessionService = { getCachedUser: () => account, subscribe: callback => { callback(account); return () => {}; } };`,
    }));
    await page.route('**/mockDb.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
        export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
        const account = ${JSON.stringify(account)};
        const originals = Array.from({ length: 32 }, (_, index) => ({
            id: 'home-review-' + (index + 1), userId: account.id, userDisplayName: account.displayName,
            userUsername: account.username, userAvatar: account.profileImageUrl,
            movieId: String(index + 1), movieTitle: 'Film ' + (index + 1), movieYear: 2026,
            moviePoster: '', text: 'Review number ' + (index + 1) + '.', rating: 4,
            createdAt: new Date(Date.parse('2026-10-01T00:00:00Z') - index * 60000).toISOString(),
            likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
        }));
        const repost = { ...originals[14], id: 'repost-review-15', isRetweet: true, originalId: originals[14].id,
            originalAuthorId: account.id, userId: 'someone-else', retweetedBy: 'Another member',
            retweetedByUserId: 'someone-else', retweetedByUsername: 'another',
            createdAt: originals[14].createdAt };
        let rows = [...originals.slice(0, 14), repost, ...originals.slice(14)];
        const listeners = new Set();
        const liveRows = () => window.__orphanPages ? originals.slice(0, 29) : rows.slice(0, 30);
        const liveWindow = () => ({
            cursor: window.__orphanPages ? { id: 'raw-orphan-30', createdAt: originals[29].createdAt }
                : { id: rows.slice(0, 30).at(-1).id, createdAt: rows.slice(0, 30).at(-1).createdAt },
            hasMore: true,
        });
        const emit = () => listeners.forEach(callback => callback(liveRows(), liveWindow()));
        let resolveDelete, rejectDelete, deletedId;
        window.__homeDeletionFixture = {
            attempts: [], pageCursors: [],
            stale: emit,
            complete: () => {
                rows = rows.filter(row => row.id !== deletedId && row.originalId !== deletedId);
                resolveDelete(); emit();
            },
            fail: () => rejectDelete(new Error('Connection interrupted')),
            fresh: () => {
                rows.unshift({ ...originals[0], id: 'genuine-new-post', text: 'A genuinely new review.',
                    createdAt: '2026-10-02T00:00:00Z' }); emit();
            },
        };
        export const mockDb = {
            currentUser: account, getMe: async () => account, updateUser: async () => {},
            getUserMovies: async () => [], subscribeToNotifications: (_id, callback) => { callback(0); return () => {}; },
            subscribeToDialogs: callback => { callback([], { cursor: null, hasMore: false }); return () => {}; },
            subscribeToReviews: callback => { listeners.add(callback); callback(liveRows(), liveWindow()); return () => listeners.delete(callback); },
            getBadgeEligibleReviewCounts: async () => ({ filmfan: 32 }),
            getOlderFeedPage: async (_dialogCursor, reviewCursor) => {
                window.__homeDeletionFixture.pageCursors.push(reviewCursor);
                if (window.__orphanPages && reviewCursor.id === 'raw-orphan-30') {
                    return { dialogs: [], reviews: [], dialogCursor: null,
                        reviewCursor: { id: 'raw-orphan-60', createdAt: originals[30].createdAt },
                        hasMoreDialogs: false, hasMoreReviews: true };
                }
                const older = window.__orphanPages ? originals.slice(30) : rows.slice(30);
                return { dialogs: [], reviews: older, dialogCursor: null,
                    reviewCursor: { id: older.at(-1).id, createdAt: older.at(-1).createdAt },
                    hasMoreDialogs: false, hasMoreReviews: false };
            },
            deleteReview: id => {
                deletedId = id; window.__homeDeletionFixture.attempts.push(id);
                return new Promise((resolve, reject) => { resolveDelete = resolve; rejectDelete = reject; });
            },
        };`,
    }));
    await page.goto('/tests/e2e/fixtures/home-review-share.html');
    await page.evaluate(async () => { await document.fonts.ready; });
    await expect(page.getByRole('article')).toHaveCount(20);
    await expect(review(page, 12)).toHaveCount(1);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
});

test('confirmed deletion disappears immediately while scrolled and stale callbacks cannot restore it', async ({ page }, testInfo) => {
    await review(page, 12).getByRole('button', { name: 'More options' }).evaluate(button => {
        button.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await review(page, 12).getByRole('button', { name: 'More options' }).evaluate(button => {
        button.addEventListener('pointerdown', () => {
            document.documentElement.dataset.beforeDeleteScroll = String(window.scrollY);
        }, { once: true });
    });
    await confirmDelete(page, 12, `/tmp/filmee-home-owned-menu-${testInfo.project.name}.png`);
    const before = await page.evaluate(() => Number(document.documentElement.dataset.beforeDeleteScroll));
    expect(before).toBeGreaterThan(1500);
    await expect(review(page, 12)).toHaveCount(0);
    await page.screenshot({ path: `/tmp/filmee-home-deleted-state-${testInfo.project.name}.png` });
    await expect(page.getByRole('dialog', { name: 'Delete review?' })).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 500);
    await fixture(page, 'stale');
    await expect(review(page, 12)).toHaveCount(0);
    await fixture(page, 'complete');
    await expect(review(page, 12)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /\d+ new posts?/ })).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__homeDeletionFixture.attempts)).toEqual(['home-review-12']);
    await expect(review(page, 13)).toHaveCount(1);
});

test('deleting your review through someone else’s repost targets the original and removes all copies', async ({ page }) => {
    await confirmDelete(page, 15);
    await expect(review(page, 15)).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__homeDeletionFixture.attempts)).toEqual(['home-review-15']);
    await fixture(page, 'stale');
    await expect(review(page, 15)).toHaveCount(0);
    await fixture(page, 'complete');
    await expect(review(page, 15)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /\d+ new posts?/ })).toHaveCount(0);
});

test('failed deletion restores the review, explains the failure, and permits one retry', async ({ page }) => {
    await confirmDelete(page, 12);
    await expect(review(page, 12)).toHaveCount(0);
    await fixture(page, 'fail');
    await expect(review(page, 12)).toHaveCount(1);
    await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t delete this review. Please try again.' })).toBeVisible();
    await confirmDelete(page, 12);
    await expect(review(page, 12)).toHaveCount(0);
    await fixture(page, 'complete');
    expect(await page.evaluate(() => (window as any).__homeDeletionFixture.attempts)).toEqual(['home-review-12', 'home-review-12']);
    await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t delete this review. Please try again.' })).toHaveCount(0);
});

test('a genuine incoming review remains pending while deletion backfill is excluded', async ({ page }) => {
    await confirmDelete(page, 12);
    await fixture(page, 'fresh');
    await expect(page.getByRole('button', { name: '1 new post', exact: true })).toBeVisible();
    await fixture(page, 'complete');
    await expect(page.getByRole('button', { name: '1 new post', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '1 new post', exact: true }).click();
    await expect(page.getByRole('article').filter({ hasText: 'A genuinely new review.' })).toHaveCount(1);
    await expect(review(page, 12)).toHaveCount(0);
});

async function navigateLocally(page: Page, path: string) {
    await page.evaluate(path => {
        history.pushState(null, '', path);
        dispatchEvent(new PopStateEvent('popstate'));
    }, path);
}

test('failed deletion after leaving and returning to Home restores the active feed and permits retry', async ({ page }) => {
    await confirmDelete(page, 12);
    await expect(review(page, 12)).toHaveCount(0);
    await navigateLocally(page, '/away');
    await expect(page.getByRole('article')).toHaveCount(0);
    await navigateLocally(page, '/home');
    await expect(review(page, 13)).toHaveCount(1);
    await expect(review(page, 12)).toHaveCount(0);
    await fixture(page, 'fail');
    await expect(review(page, 12)).toHaveCount(1);
    await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t delete this review. Please try again.' })).toBeVisible();
    await confirmDelete(page, 12);
    await fixture(page, 'complete');
    await expect(review(page, 12)).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__homeDeletionFixture.attempts)).toEqual(['home-review-12', 'home-review-12']);
});

test('raw orphan rows preserve pagination boundaries and empty hydrated pages advance exactly once', async ({ page }) => {
    await expect.poll(async () => {
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        return review(page, 32).count();
    }).toBe(1);
    expect(await page.evaluate(() => (window as any).__homeDeletionFixture.pageCursors.map(cursor => cursor.id)))
        .toEqual(['raw-orphan-30', 'raw-orphan-60']);
    await navigateLocally(page, '/away');
    await expect(page.getByRole('article')).toHaveCount(0);
    await navigateLocally(page, '/home');
    await expect(review(page, 32)).toHaveCount(1);
    await fixture(page, 'stale');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.locator('[data-activity-loader]')).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__homeDeletionFixture.pageCursors.map(cursor => cursor.id)))
        .toEqual(['raw-orphan-30', 'raw-orphan-60']);
});
