import { expect, test, type Page } from '@playwright/test';

// Two isolated accounts share a controlled backend. Real details, composer,
// optimistic hooks, notifications and PWA resume logic run unchanged.
const accounts = {
    harry: { id: 'harry', username: 'iamharryghai', displayName: 'Harry Ghai', profileImageUrl: '/filmee-mark.svg', isProfileSetup: true },
    raj: { id: 'raj', username: 'raj283', displayName: 'Raj', profileImageUrl: '/filmee-mark.svg', isProfileSetup: true },
};
type Row = Record<string, any>;
class SharedBackend {
    comments: Row[] = [];
    notifications: Row[] = [];
    post: Row = { id: 'shared-post', userId: 'harry', userDisplayName: 'Harry Ghai', userUsername: 'iamharryghai',
        user: 'Harry Ghai', username: 'iamharryghai', userAvatar: '/filmee-mark.svg',
        movieId: '1', movieTitle: 'The Conjuring: Last Rites', movieYear: 2025, moviePoster: '',
        rating: 3, ratingMode: 'stars', text: 'It felt like an ending.', createdAt: '2026-10-09T11:29:00Z',
        likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [] };
    sessions = new Map<Page, { user: keyof typeof accounts; streams: Map<string, string>; suspended: boolean }>();
    subscriptions = 0;
    value(stream: string, user: string) {
        if (stream === 'missing-comments') return [];
        if (stream === 'missing-post') return null;
        if (stream === 'comments') return this.comments;
        if (stream === 'post') return this.post;
        const rows = this.notifications.filter(row => row.recipientId === user);
        return stream === 'unread' ? rows.filter(row => !row.read).length : rows;
    }
    async emit() {
        await Promise.all([...this.sessions].filter(([, session]) => !session.suspended).flatMap(([page, session]) =>
            [...session.streams].map(([token, stream]) => page.evaluate(({ token, value }) => {
                (window as any).__liveDeliver(token, value);
            }, { token, value: this.value(stream, session.user) }))));
    }
    notice(sender: keyof typeof accounts, recipientId: string, type: string, contentType: string, comment?: Row) {
        if (sender === recipientId) return;
        const author = accounts[sender];
        this.notifications.unshift({ id: `notice-${this.notifications.length + 1}`, recipientId, senderId: sender,
            senderName: author.displayName, senderUsername: author.username, type, contentType,
            postId: this.post.id, commentId: comment?.id, parentCommentId: comment?.parentId,
            postText: comment?.text || 'liked your review', createdAt: new Date().toISOString(), read: false });
    }
    async attach(page: Page, user: keyof typeof accounts, standalone = false) {
        const session = { user, streams: new Map<string, string>(), suspended: false };
        this.sessions.set(page, session);
        await page.addInitScript(({ account, standalone }) => {
            (window as any).__account = account;
            Object.defineProperty(navigator, 'standalone', { value: standalone });
            let hidden = false;
            Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' });
            (window as any).__visibility = (value: boolean) => { hidden = value; document.dispatchEvent(new Event('visibilitychange')); };
        }, { account: accounts[user], standalone });
        await page.exposeBinding('__server', async (_source, command: Row) => {
            if (command.op === 'subscribe') {
                const stream = command.id && command.id !== this.post.id && ['comments', 'post'].includes(command.stream) ? 'missing-' + command.stream : command.stream;
                session.streams.set(command.token, stream); this.subscriptions++;
                return this.value(stream, user);
            }
            if (command.op === 'unsubscribe') { session.streams.delete(command.token); return; }
            if (command.op === 'comments') return command.id === this.post.id ? this.comments : [];
            if (command.op === 'add') {
                if (command.postId !== this.post.id) throw new Error('Wrong conversation target');
                const author = accounts[user];
                const comment = { id: `comment-${this.comments.length + 1}`, dialogId: this.post.id, parentId: command.parentId,
                    userId: user, user: author.displayName, username: author.username, userAvatar: author.profileImageUrl,
                    text: command.text, createdAt: new Date().toISOString(), likes: 0, likedBy: [] };
                this.comments.push(comment); this.post.comments = this.comments.length;
                const parent = this.comments.find(row => row.id === command.parentId);
                for (const recipient of new Set([this.post.userId, parent?.userId].filter(Boolean))) {
                    this.notice(user, recipient, 'comment', command.type, comment);
                }
                await this.emit(); return comment;
            }
            if (command.op === 'like-comment') {
                const row = this.comments.find(row => row.id === command.id)!;
                row.likedBy = row.likedBy.filter((id: string) => id !== user);
                if (command.liked) row.likedBy.push(user);
                row.likes = row.likedBy.length;
                if (command.liked) this.notice(user, row.userId, 'like', command.type, row);
                await this.emit(); return { likes: row.likes, likedBy: row.likedBy };
            }
            if (command.op === 'like-post') {
                const liked = this.post.likedBy.includes(user);
                this.post.likedBy = this.post.likedBy.filter((id: string) => id !== user);
                if (!liked) this.post.likedBy.push(user);
                this.post.likes = this.post.likedBy.length;
                if (!liked) this.notice(user, this.post.userId, 'like', command.type);
                await this.emit(); return { likes: this.post.likes, likedBy: this.post.likedBy };
            }
            if (command.op === 'read') {
                this.notifications.forEach(row => { if (row.recipientId === user && command.ids.includes(row.id)) row.read = true; });
                await this.emit();
            }
        });
        await page.route('https://**/*', route => route.abort());
        await page.route('**/services/authSessionService.ts*', route => route.fulfill({ contentType: 'application/javascript', body:
            `export const authSessionService = { getCachedUser: () => window.__account, subscribe: cb => { cb(window.__account); return () => {}; } };` }));
        await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
            import { subscribeWithSessionRecovery } from '/utils/sessionSubscription.ts';
            export const DEFAULT_AVATAR = '/filmee-mark.svg'; export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
            const callbacks = new Map(); let sequence = 0;
            const type = new URLSearchParams(location.search).get('type') || 'review';
            window.__liveDeliver = (token, value) => callbacks.get(token)?.(value);
            const subscribe = (stream, cb, id) => {
                const token = String(++sequence); callbacks.set(token, cb);
                window.__server({op: 'subscribe', stream, token, id}).then(value => callbacks.get(token)?.(value));
                return () => { callbacks.delete(token); void window.__server({op: 'unsubscribe', token}); };
            };
            const profiles = ${JSON.stringify(accounts)};
            export const mockDb = { currentUser: window.__account, getMe: async () => window.__account,
                getComments: id => window.__server({op: 'comments', id}),
                subscribeToComments: (id, cb) => subscribe('comments', cb, id),
                subscribeToConversationPost: (_type, id, cb) => subscribe('post', cb, id),
                subscribeToNotifications: (_id, cb) => subscribe('notifications', cb),
                subscribeToUnreadNotificationCount: (_id, cb) => subscribeWithSessionRecovery(next => subscribe('unread', next), cb, console.error),
                subscribeToUser: (id, cb) => { cb(profiles[id] || null); return () => {}; },
                getUserStats: async () => ({ reviewsCount: 0 }),
                getUserByUsername: async username => Object.values(profiles).find(user => user.username === username) || null,
                addComment: (_id, text, parentId) => window.__server({op: 'add', postId: _id, text, parentId, type}),
                toggleCommentLike: (id, liked) => window.__server({op: 'like-comment', id, liked, type}),
                toggleReviewLike: () => window.__server({op: 'like-post', type}),
                toggleDialogLike: () => window.__server({op: 'like-post', type}),
                markNotificationsAsRead: (_id, rows) => window.__server({op: 'read', ids: rows.map(row => row.id)}),
            };` }));
    }
}

async function reply(page: Page, to: string, text: string) {
    await page.getByRole('button', { name: to, exact: true }).click();
    const composer = page.getByRole('dialog');
    await composer.getByRole('textbox', { name: 'Reply text' }).fill(text);
    await composer.getByRole('button', { name: 'Reply', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Reply text' })).toHaveCount(0);
}

test('Harry PWA and Raj browser receive the same nested replies, likes and alerts without refresh', async ({ page: harry, browser, baseURL }) => {
    test.setTimeout(60_000);
    const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const raj = await context.newPage();
    const backend = new SharedBackend();
    try {
        await backend.attach(harry, 'harry', true); await backend.attach(raj, 'raj');
        await harry.goto('/tests/e2e/fixtures/live-conversation.html');
        await raj.goto('/tests/e2e/fixtures/live-conversation.html');
        await expect(harry.getByText('No replies yet')).toBeVisible();
        await reply(raj, 'Join the conversation', 'It was below average for me');
        await expect(harry.getByText('It was below average for me', { exact: true })).toBeVisible({ timeout: 3000 });
        await reply(harry, 'Reply to Raj', 'I will still call it better than average');
        await expect(raj.getByText('I will still call it better than average', { exact: true })).toBeVisible({ timeout: 3000 });
        await reply(raj, 'Reply to Harry Ghai', 'Ending was the worst for me');
        for (const page of [harry, raj]) {
            await expect(page.getByText('Ending was the worst for me', { exact: true })).toHaveCount(1, { timeout: 3000 });
            await expect(page.getByText('3 replies', { exact: true })).toBeVisible();
        }
        await raj.getByRole('button', { name: "Like Harry Ghai's comment. 0 likes" }).click();
        await expect(harry.getByRole('button', { name: "Like Harry Ghai's comment. 1 likes" })).toBeVisible({ timeout: 3000 });
        await raj.getByRole('button', { name: 'Like. 0 likes', exact: true }).click();
        await expect(harry.getByRole('button', { name: 'Like. 1 likes', exact: true })).toHaveText('Like1', { timeout: 3000 });
        await expect(harry.getByTestId('unread-count')).toHaveText('4 unread');
        await harry.getByRole('button', { name: 'Alerts', exact: true }).click();
        await expect(harry.getByText('“Ending was the worst for me”')).toBeVisible({ timeout: 3000 });
        await expect(harry.getByTestId('unread-count')).toHaveText('0 unread');
        await harry.getByRole('button', { name: 'Thread', exact: true }).click();
        await expect(harry.getByText('Ending was the worst for me', { exact: true })).toBeVisible();
        const connections = backend.subscriptions;
        backend.sessions.get(harry)!.suspended = true;
        await harry.evaluate(() => (window as any).__visibility(true));
        await reply(raj, 'Join the conversation', 'A reply sent while the PWA was suspended');
        await expect(harry.getByText('A reply sent while the PWA was suspended', { exact: true })).toHaveCount(0);
        backend.sessions.get(harry)!.suspended = false;
        await harry.evaluate(() => { (window as any).__visibility(false); window.dispatchEvent(new Event('pageshow')); window.dispatchEvent(new Event('online')); });
        await expect(harry.getByText('A reply sent while the PWA was suspended', { exact: true })).toBeVisible({ timeout: 3000 });
        await expect(harry.getByText('4 replies', { exact: true })).toBeVisible();
        expect(backend.subscriptions).toBeGreaterThan(connections);
        await expect(harry.getByTestId('unread-count')).toHaveText('1 unread');
    } finally { backend.sessions.clear(); await context.close(); }
});

for (const repost of [false, true]) test(`${repost ? 'reposted ' : ''}dialog replies also update across separate sessions while open`, async ({ page: harry, browser, baseURL }) => {
    const context = await browser.newContext({ baseURL }); const raj = await context.newPage();
    const backend = new SharedBackend();
    try {
        await backend.attach(harry, 'harry', true); await backend.attach(raj, 'raj');
        await harry.goto('/tests/e2e/fixtures/live-conversation.html?type=dialog' + (repost ? '&repost=1' : ''));
        await raj.goto('/tests/e2e/fixtures/live-conversation.html?type=dialog' + (repost ? '&repost=1' : ''));
        await reply(raj, 'Reply. 0 comments', 'A live dialog reply');
        await expect(harry.getByText('A live dialog reply', { exact: true })).toBeVisible({ timeout: 3000 });
        await reply(harry, 'Reply to Raj', 'A nested live dialog reply');
        await expect(raj.getByText('A nested live dialog reply', { exact: true })).toBeVisible({ timeout: 3000 });
        await raj.getByRole('button', { name: 'Like. 0 likes', exact: true }).click();
        await expect(harry.getByRole('button', { name: 'Like. 1 likes', exact: true })).toBeVisible({ timeout: 3000 });
    } finally { backend.sessions.clear(); await context.close(); }
});
