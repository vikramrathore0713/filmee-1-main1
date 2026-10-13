import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupOwnedAccount } from '../shared/sparkAccountDeletion';

type Reference = { path: string };
type Query = { collection: Reference; field?: string; pageSize?: number };
const empty = { empty: true, docs: [] };
function fixture() {
    const deleted: string[] = [];
    const getDocsFromServer = vi.fn<(query: Query) => Promise<typeof empty>>().mockResolvedValue(empty);
    const sdk = {
        collection: (_db: unknown, ...parts: string[]) => ({ path: parts.join('/') }),
        doc: (_db: unknown, ...parts: string[]) => ({ path: parts.join('/') }),
        where: (field: string) => ({ field }), limit: (pageSize: number) => ({ pageSize }),
        query: (collection: Reference, ...constraints: Array<{ field?: string; pageSize?: number }>) => ({ collection, ...constraints.find(item => item.field), ...constraints.find(item => item.pageSize) }),
        getDocFromServer: vi.fn(async (ref: Reference) => ({ exists: () => ref.path === 'users/owner', data: () => ({}) })),
        getDocsFromServer, serverTimestamp: () => 'server-time',
        writeBatch: () => ({ set: vi.fn(), update: vi.fn(), delete: (ref: Reference) => deleted.push(ref.path), commit: vi.fn(async () => {}) }),
    };
    const cleanup = (progress = vi.fn()) => cleanupOwnedAccount({} as never, 'owner', vi.fn(), sdk as unknown as Parameters<typeof cleanupOwnedAccount>[3], progress);
    return { sdk, cleanup, deleted };
}

afterEach(() => vi.useRealTimers());
describe('account deletion cleanup scheduling', () => {
    it('finishes empty-account queries in four latency rounds while cleaning reactions too', async () => {
        vi.useFakeTimers();
        const { sdk, cleanup, deleted } = fixture();
        sdk.getDocsFromServer.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve(empty), 3000)));
        const start = Date.now();
        const progress = vi.fn();
        const task = cleanup(progress);
        await vi.runAllTimersAsync();
        await task;
        expect(sdk.getDocsFromServer).toHaveBeenCalledTimes(19);
        expect(Date.now() - start).toBe(12_000);
        expect(deleted).toEqual(['users/owner']);
        expect(progress.mock.calls.map(call => call[0])).toEqual([
            'Preparing account deletion…', 'Removing your posts and replies…',
            'Removing your lists and connections…', 'Removing your profile…',
        ]);
    });

    it('removes dependent content before its parent, paginates, and avoids duplicate deletes for overlapping filters', async () => {
        const records = new Map<string, Record<string, string>>([
            ['users/owner', {}],
            ['dialogs/post', { userId: 'owner' }],
            ['comments/reply', { userId: 'other', dialogId: 'post' }],
            ['reviews/repost', { userId: 'other', originalId: 'post' }],
            ['notifications/self', { senderId: 'owner', recipientId: 'owner' }],
            ['follows/self', { followerId: 'owner', followingId: 'owner' }],
            ['reviews/other-post', { userId: 'other' }],
            ['comments/other-reply', { userId: 'other', dialogId: 'other-post' }],
            ...Array.from({ length: 205 }, (_, i) => [`user_movies/${i}`, { userId: 'owner' }] as [string, Record<string, string>]),
            ...Array.from({ length: 16 }, (_, i) => [`media/${i}`, { ownerId: 'owner' }] as [string, Record<string, string>]),
        ]);
        const removed: string[] = [];
        const getPages = vi.fn(async (query: Query & { value: string }) => {
            const docs = [...records].filter(([path, data]) => path.startsWith(query.collection.path + '/')
                && path.split('/').length === query.collection.path.split('/').length + 1
                && (!query.field || data[query.field] === query.value)).slice(0, query.pageSize)
                .map(([path]) => ({ id: path.split('/').at(-1)!, ref: { path } }));
            return { empty: docs.length === 0, docs };
        });
        const { sdk } = fixture();
        const storeSdk = {
            ...sdk, where: (field: string, _operator: string, value: string) => ({ field, value }),
            getDocsFromServer: getPages,
            getDocFromServer: async (ref: Reference) => ({ exists: () => records.has(ref.path), data: () => records.get(ref.path) }),
            writeBatch: () => {
                const operations: Array<() => void> = [];
                return {
                    set: (ref: Reference, data: Record<string, string>) => operations.push(() => { records.set(ref.path, data); }),
                    update: () => {},
                    delete: (ref: Reference) => operations.push(() => {
                        expect(records.has(ref.path), `duplicate delete: ${ref.path}`).toBe(true);
                        if (['comments/reply', 'reviews/repost'].includes(ref.path)) expect(records.has('dialogs/post')).toBe(true);
                        records.delete(ref.path); removed.push(ref.path);
                    }),
                    commit: async () => { operations.forEach(operation => operation()); },
                };
            },
        };
        await cleanupOwnedAccount({} as never, 'owner', vi.fn(), storeSdk as unknown as Parameters<typeof cleanupOwnedAccount>[3]);
        expect(records.has('account_deletions/owner')).toBe(true);
        expect([...records.keys()].sort()).toEqual(['account_deletions/owner', 'comments/other-reply', 'reviews/other-post']);
        expect(removed.at(-1)).toBe('users/owner');
        expect(getPages.mock.calls.filter(([query]) => query.collection.path === 'user_movies')).toHaveLength(4);
        const mediaPages = getPages.mock.calls.filter(([query]) => query.collection.path === 'media');
        expect(mediaPages).toHaveLength(3);
        expect(mediaPages.every(([query]) => query.pageSize === 8)).toBe(true);
        expect(removed.filter(path => path === 'notifications/self')).toHaveLength(1);
        expect(removed.filter(path => path === 'follows/self')).toHaveLength(1);
    });

    it('waits for concurrent cleanup to settle before reporting failure and preserves the profile for retry', async () => {
        const { sdk, cleanup, deleted } = fixture();
        let release!: (page: typeof empty) => void;
        sdk.getDocsFromServer.mockImplementation(query => {
            if (query.collection.path === 'user_movies') return Promise.reject(new Error('offline'));
            if (query.collection.path === 'media') return new Promise(resolve => { release = resolve; });
            return Promise.resolve(empty);
        });
        let settled = false;
        const task = cleanup().catch(error => { settled = true; return error; });
        await vi.waitFor(() => expect(release).toBeTypeOf('function'));
        expect(settled).toBe(false);
        expect(deleted).not.toContain('users/owner');
        release(empty);
        expect(await task).toMatchObject({ message: 'offline' });
        expect(deleted).not.toContain('users/owner');
    });
});
