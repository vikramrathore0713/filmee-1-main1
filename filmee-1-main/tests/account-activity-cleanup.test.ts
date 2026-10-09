import { describe, expect, it, vi } from 'vitest';
import { cleanupOwnedAccount } from '../shared/sparkAccountDeletion';
import { deleteCommentWithCount } from '../shared/commentLifecycle';

type Ref = { path: string };
type Data = Record<string, unknown>;
type Filter = { field: string; operator: string; value: string };
type Query = { collection: Ref; filter?: Filter };

function store(seed: Record<string, Data>) {
    const records = new Map(Object.entries({ 'users/owner': {}, ...seed }));
    const queries: Query[] = [];
    let failTransaction = false;
    let retry: (() => void) | undefined;
    const snapshot = (ref: Ref) => {
        const value = records.get(ref.path);
        return { ref, id: ref.path.split('/').at(-1)!, exists: () => value !== undefined, data: () => ({ ...value }) };
    };
    const writer = () => {
        const operations: Array<() => void> = [];
        return {
            set: (ref: Ref, data: Data) => operations.push(() => records.set(ref.path, data)),
            update: (ref: Ref, data: Data) => operations.push(() => records.set(ref.path, { ...records.get(ref.path), ...data })),
            delete: (ref: Ref) => operations.push(() => records.delete(ref.path)),
            commit: async () => { operations.forEach(operation => operation()); },
        };
    };
    const sdk = {
        collection: (_db: unknown, ...parts: string[]) => ({ path: parts.join('/') }),
        doc: (_db: unknown, ...parts: string[]) => ({ path: parts.join('/') }),
        where: (field: string, operator: string, value: string) => ({ field, operator, value }),
        limit: () => ({}), serverTimestamp: () => 'server-time',
        query: (collection: Ref, ...filters: Partial<Filter>[]) => ({ collection, filter: filters.find(filter => filter.field) }),
        getDocFromServer: async (ref: Ref) => snapshot(ref),
        getDocsFromServer: async (query: Query) => {
            queries.push(query);
            const docs = [...records].filter(([path, data]) => {
                if (!path.startsWith(query.collection.path + '/') || path.split('/').length !== query.collection.path.split('/').length + 1) return false;
                const filter = query.filter;
                if (!filter) return true;
                const value = data[filter.field];
                return filter.operator === 'array-contains' ? Array.isArray(value) && value.includes(filter.value) : value === filter.value;
            }).slice(0, 100).map(([path]) => snapshot({ path }));
            return { empty: docs.length === 0, docs };
        },
        writeBatch: writer,
        runTransaction: async (_db: unknown, operation: (transaction: unknown) => Promise<unknown>) => {
            let writes = writer();
            let result = await operation({ ...writes, get: async (ref: Ref) => snapshot(ref) });
            if (retry) {
                const mutate = retry; retry = undefined; mutate();
                writes = writer();
                result = await operation({ ...writes, get: async (ref: Ref) => snapshot(ref) });
            }
            if (failTransaction) throw new Error('interrupted commit');
            await writes.commit();
            return result;
        },
    };
    const compatible = sdk as unknown as Parameters<typeof cleanupOwnedAccount>[3];
    return {
        records, queries, sdk: compatible,
        cleanup: () => cleanupOwnedAccount({} as never, 'owner', vi.fn(), compatible),
        fail: (value: boolean) => { failTransaction = value; },
        retry: (mutate: () => void) => { retry = mutate; },
    };
}

describe('account deletion activity consistency', () => {
    it('removes only the deleted account’s replies, likes, reposts and alerts, retaining other members’ counts', async () => {
        const f = store({
            'reviews/retained': { userId: 'other', comments: 3, likedBy: ['owner', 'other'], likes: 2, repostedBy: ['owner', 'third'], reposts: 2 },
            'dialogs/dialog-like': { userId: 'other', comments: 1, likedBy: ['owner'], likes: 1 },
            'reviews/wrapper': { userId: 'other', isRetweet: true, originalId: 'retained', retweetedByUserId: 'owner' },
            'comments/ours': { userId: 'owner', dialogId: 'retained' },
            'comments/our-reply': { userId: 'owner', dialogId: 'retained', parentId: 'ours' },
            'comments/other': { userId: 'other', dialogId: 'retained', likedBy: ['third', 'owner'], likes: 2 },
            'comments/our-dialog-reply': { userId: 'owner', dialogId: 'retained-dialog' },
            'dialogs/retained-dialog': { userId: 'other', comments: 1 },
            'dialogs/own-post': { userId: 'owner', comments: 1 },
            'comments/on-own-post': { userId: 'third', dialogId: 'own-post' },
            'notifications/from-owner': { senderId: 'owner', recipientId: 'other', postId: 'retained' },
            'notifications/to-owner': { senderId: 'other', recipientId: 'owner' },
            'notifications/on-own-post': { senderId: 'other', recipientId: 'third', postId: 'own-post' },
            'notifications/unrelated': { senderId: 'other', recipientId: 'third', postId: 'retained' },
        });
        await f.cleanup();
        expect(f.records.get('reviews/retained')).toMatchObject({ comments: 1, likedBy: ['other'], likes: 1, repostedBy: ['third'], reposts: 1 });
        expect(f.records.get('dialogs/dialog-like')).toMatchObject({ likedBy: [], likes: 0 });
        expect(f.records.get('dialogs/retained-dialog')).toMatchObject({ comments: 0 });
        expect(f.records.get('comments/other')).toMatchObject({ likedBy: ['third'], likes: 1 });
        expect([...f.records.keys()].filter(path => path.startsWith('notifications/'))).toEqual(['notifications/unrelated']);
        expect(f.records.has('comments/ours')).toBe(false);
        expect(f.records.has('comments/our-reply')).toBe(false);
        expect(f.records.has('reviews/wrapper')).toBe(false);
        expect(f.records.has('dialogs/own-post')).toBe(false);
        expect(f.records.has('users/owner')).toBe(false);
        await f.cleanup();
        expect(f.records.get('reviews/retained')).toMatchObject({ comments: 1, likes: 1, reposts: 1 });
    });

    it('a failed comment/count commit keeps both intact and retry decrements exactly once', async () => {
        const f = store({
            'reviews/post': { userId: 'other', comments: 1 },
            'comments/ours': { userId: 'owner', dialogId: 'post' },
        });
        f.fail(true);
        await expect(f.cleanup()).rejects.toThrow('interrupted commit');
        expect(f.records.get('reviews/post')?.comments).toBe(1);
        expect(f.records.has('comments/ours')).toBe(true);
        expect(f.records.get('users/owner')?.accountDeletionPending).toBe(true);
        f.fail(false);
        await f.cleanup(); await f.cleanup();
        expect(f.records.get('reviews/post')?.comments).toBe(0);
    });

    it('preserves a concurrent member’s like on transaction retry', async () => {
        const f = store({ 'reviews/post': { userId: 'other', likedBy: ['owner', 'other'], likes: 2 } });
        f.retry(() => f.records.set('reviews/post', { userId: 'other', likedBy: ['owner', 'other', 'concurrent'], likes: 3 }));
        await f.cleanup();
        expect(f.records.get('reviews/post')).toMatchObject({ likedBy: ['other', 'concurrent'], likes: 2 });
    });

    it('paginates more than 200 reacted posts without skipping any or touching unrelated reactions', async () => {
        const f = store(Object.fromEntries(Array.from({ length: 205 }, (_, index) => [`reviews/${index}`, {
            userId: 'other', likedBy: ['owner', 'other'], likes: 2,
        }])));
        await f.cleanup();
        expect([...f.records].filter(([path]) => path.startsWith('reviews/')).every(([, data]) => data.likes === 1 && JSON.stringify(data.likedBy) === '["other"]')).toBe(true);
        expect(f.queries.filter(query => query.collection.path === 'reviews' && query.filter?.field === 'likedBy')).toHaveLength(4);
    });

    it('cleans a reply after its parent post is gone and never allows another UID’s comment to be deleted', async () => {
        const f = store({
            'comments/orphan': { userId: 'owner', dialogId: 'gone' },
            'comments/other': { userId: 'other', dialogId: 'post' },
            'reviews/post': { userId: 'other', comments: 0 },
        });
        await expect(deleteCommentWithCount({} as never, 'other', f.sdk, 'owner')).rejects.toThrow('Not authorized');
        await f.cleanup();
        expect(f.records.has('comments/orphan')).toBe(false);
        expect(f.records.has('comments/other')).toBe(true);
        expect(f.records.get('reviews/post')?.comments).toBe(0);
    });

    it('ordinary comment deletion stays compatible with the existing count-only permission', async () => {
        const f = store({
            'reviews/post': { userId: 'other', comments: 1 },
            'comments/ours': { userId: 'owner', dialogId: 'post' },
        });
        await deleteCommentWithCount({} as never, 'ours', f.sdk, 'owner');
        expect(f.records.get('reviews/post')).toEqual({ userId: 'other', comments: 0 });
        expect(f.records.has('comments/ours')).toBe(false);
    });
});
