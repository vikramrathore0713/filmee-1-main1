import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }, info) => {
    await page.addInitScript(mode => {
        (window as any).__receiptFailure = mode;
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    }, info.title.includes('brief') ? 'unavailable' : info.title.includes('persistent') ? 'permission-denied' : '');
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { results: [], total_pages: 1 } }));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `const account = { id: 'receipt-member', username: 'filmfan', displayName: 'Film fan', isProfileSetup: true };
        export const authSessionService = { getCachedUser: () => account, subscribe: callback => { callback(account); return () => {}; } };`,
    }));
    await page.route('**/mockDb.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
        export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
        const account = { id: 'receipt-member', username: 'filmfan', displayName: 'Film fan', isProfileSetup: true };
        let rows = [{ id: 'notice-rohan', recipientId: account.id, senderId: 'rohan', senderName: 'Rohan',
            senderUsername: 'rohan', type: 'like', postId: 'review-original', contentType: 'review',
            createdAt: new Date().toISOString(), read: false },
            { id: 'notice-test', recipientId: account.id, senderId: 'test', senderName: 'test',
                senderUsername: 'test', type: 'repost', postId: 'review-original', contentType: 'review',
                createdAt: '2026-07-13T00:00:00Z', read: true }];
        const listeners = new Set();
        const badges = new Set();
        const profiles = new Map([['rohan', { id: 'rohan', displayName: 'Rohan', username: 'rohan' }], ['test', { id: 'test', displayName: 'test', username: 'test' }], ['ava', { id: 'ava', displayName: 'Ava', username: 'ava' }]]);
        const profileCallbacks = new Map();

        const unreadCount = () => 1 + rows.filter(row => !row.read).length; // One unseen older unread row remains.
        const emit = () => { listeners.forEach(callback => callback([...rows])); badges.forEach(callback => callback(unreadCount())); };
        window.__receiptFixture = { attempts: [], removeSender: (id, pending = false) => { const profile = pending ? { ...profiles.get(id), accountDeletionPending: true } : null; profiles.set(id, profile); profileCallbacks.get(id)?.forEach(callback => callback(profile)); }, rename: () => { const profile = { id: 'rohan', displayName: 'Rohan Updated', username: 'new-rohan', profileImageUrl: '/filmee-mark.svg' }; profiles.set('rohan', profile); profileCallbacks.get('rohan')?.forEach(callback => callback(profile)); }, allowRetry: () => { window.__receiptFailure = ''; },
            incoming: () => { rows.unshift({ ...rows[0], id: 'notice-incoming', senderName: 'Ava', senderId: 'ava', read: false }); emit(); } };
        let failedOnce = false;
        export const mockDb = {
            currentUser: account, getMe: async () => account,
            subscribeToUser: (id, callback) => {
                if (!profileCallbacks.has(id)) profileCallbacks.set(id, new Set());
                profileCallbacks.get(id).add(callback); callback(profiles.get(id) || null);
                return () => profileCallbacks.get(id).delete(callback);
            },
            subscribeToNotifications: (_id, callback) => { listeners.add(callback); callback([...rows]); return () => listeners.delete(callback); },
            subscribeToUnreadNotificationCount: (_id, callback) => { badges.add(callback); callback(unreadCount()); return () => badges.delete(callback); },
            markNotificationsAsRead: async (id, notifications) => {
                window.__receiptFixture.attempts.push({ userId: id, ids: notifications.map(row => row.id) });
                if (window.__receiptFailure === 'permission-denied' || (window.__receiptFailure === 'unavailable' && !failedOnce)) {
                    failedOnce = true; throw { code: window.__receiptFailure };
                }
                await new Promise(resolve => setTimeout(resolve, 150));
                const ids = new Set(notifications.map(row => row.id));
                rows = rows.map(row => ids.has(row.id) ? { ...row, read: true } : row); emit();
            },
        };`,
    }));
    await page.goto('/tests/e2e/fixtures/notification-receipts.html');
    await expect(page.getByRole('heading', { name: 'Notifications', exact: true })).toBeVisible();
    await expect(page.getByText('Rohan', { exact: true })).toBeVisible();
});

test('loaded and incoming notifications save their read status without clearing unseen unread badges', async ({ page }, info) => {
    const title = page.getByRole('heading', { name: 'Notifications', exact: true });
    await expect(page.locator('header')).toContainText('Notifications');
    await expect(page.getByText('Activity', { exact: true })).toHaveCount(0);
    const titleBounds = (await title.boundingBox())!;
    const headerRow = (await page.locator('header > div').first().boundingBox())!;
    expect(titleBounds.x + titleBounds.width / 2).toBeCloseTo(headerRow.x + headerRow.width / 2, 0);
    expect(titleBounds.y + titleBounds.height / 2).toBeCloseTo(headerRow.y + headerRow.height / 2, 0);
    // Development StrictMode remounts once; both receipts must target only
    // the notification that was actually loaded for this recipient.
    await expect.poll(() => page.evaluate(() => [...new Set((window as any).__receiptFixture.attempts.map(
        (attempt: { userId: string; ids: string[] }) => `${attempt.userId}:${attempt.ids.join(',')}`,
    ))])).toEqual(['receipt-member:notice-rohan']);
    await expect(page.getByRole('status').filter({ hasText: '1 unread notification' })).toHaveCount(1);
    await page.evaluate(() => (window as any).__receiptFixture.incoming());
    await expect(page.getByText('Ava', { exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as any).__receiptFixture.attempts.at(-1).ids)).toEqual(['notice-incoming']);
    await expect(page.getByRole('status').filter({ hasText: '1 unread notification' })).toHaveCount(1);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'New', exact: true })).toBeVisible();
    await page.screenshot({ path: `/tmp/filmee-notifications-fixed-${info.project.name}.png` });
});

test('a retained hidden notifications page cannot acknowledge unseen notifications', async ({page}) => {
    await expect.poll(() => page.evaluate(() => (window as any).__receiptFixture.attempts.length)).toBeGreaterThan(0);
    await page.waitForTimeout(200);
    await page.getByRole('button',{name:'Home',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Retained Home'})).toBeVisible();
    const attempts = await page.evaluate(() => (window as any).__receiptFixture.attempts.length);
    await page.evaluate(() => (window as any).__receiptFixture.incoming());
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => (window as any).__receiptFixture.attempts.length)).toBe(attempts);
    await page.getByRole('button',{name:/^Notifications(?:,|$)/}).click();
    await expect(page.getByText('Ava',{exact:true})).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as any).__receiptFixture.attempts.some((attempt:any) => attempt.ids.includes('notice-incoming')))).toBe(true);
});

test('brief connection failure retries quietly and keeps notifications usable', async ({ page }) => {
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => (window as any).__receiptFixture.attempts.length)).toBe(2);
    await expect(page.getByRole('status').filter({ hasText: '1 unread notification' })).toHaveCount(1);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText('Rohan', { exact: true })).toBeVisible();
});

test('persistent write failure keeps the unread badge and a working retry', async ({ page }) => {
    await expect(page.getByRole('alert')).toContainText('We could not update your unread status.');
    await expect(page.getByRole('status').filter({ hasText: '2 unread notifications' })).toHaveCount(1);
    await page.evaluate(() => (window as any).__receiptFixture.allowRetry());
    await page.getByRole('button', { name: 'Retry unread update' }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: '1 unread notification' })).toHaveCount(1);
    await expect(page.getByText('Rohan', { exact: true })).toBeVisible();
});


test('historical notifications update a renamed sender and use their permanent account ID', async ({ page }) => {
    await page.evaluate(() => (window as any).__receiptFixture.rename());
    await expect(page.getByText('Rohan Updated', { exact: true })).toBeVisible();
    await expect(page.getByText('Rohan', { exact: true })).toHaveCount(0);
    const avatar = page.getByRole('button', { name: "Open Rohan Updated's profile" });
    await expect(avatar.locator('img')).toHaveAttribute('src', '/filmee-mark.svg');
    await avatar.click();
    await expect(page).toHaveURL(/\/user\/rohan$/);
});


test('deleted and deleting senders disappear from historical activity and leave a clear empty state', async ({ page }) => {
    await page.evaluate(() => (window as any).__receiptFixture.removeSender('rohan', true));
    await expect(page.getByText('Rohan', { exact: true })).toHaveCount(0);
    await expect(page.getByText('test', { exact: true })).toBeVisible();
    await page.evaluate(() => (window as any).__receiptFixture.removeSender('test'));
    await expect(page.getByText('test', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'No notifications', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'New', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Earlier', exact: true })).toHaveCount(0);
});
