/**
 * Small account-scoped cache for the signed-in home feed.
 *
 * Feed content is intentionally kept out of Firestore's unrestricted browser
 * persistence so Filmee can enforce a short retention window and clear one
 * account without retaining another account's timeline on a shared device.
 */

import { Dialog, FeedItem, Review } from '../types';
import { getHomePostId, withoutDeletedHomePosts } from './homeFeedReconciliation';
import type { FeedPageCursor } from '../mockDb';

export interface CachedFeedV1 {
    version: 1;
    userId: string;
    savedAt: number;
    expiresAt: number;
    dialogs: Dialog[];
    reviews: Review[];
}

export interface HomeFeedSnapshot {
    feed: FeedItem[];
    dialogs: Dialog[];
    reviews: Review[];
    savedAt: number | null;
}

export interface HomeNavigationSnapshot extends HomeFeedSnapshot {
    userId: string;
    visibleFeedCount: number;
    pagedDialogs: Dialog[];
    pagedReviews: Review[];
    hasMoreDialogs: boolean;
    hasMoreReviews: boolean;
    dialogCursor?: FeedPageCursor | null;
    reviewCursor?: FeedPageCursor | null;
    dialogsPaged?: boolean;
    reviewsPaged?: boolean;
}

interface PostChange {
    userId: string;
    type: 'dialog' | 'review';
    postId: string;
    deleted: boolean;
    dialogs: Dialog[];
    reviews: Review[];
    pagedDialogs: Dialog[];
    pagedReviews: Review[];
}

const DB_NAME = 'filmee-offline';
const DB_VERSION = 1;
const STORE_NAME = 'feed-v1';
const CACHE_VERSION = 1 as const;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHED_ITEMS = 30;
const LEGACY_KEYS = [
    'filmee_feed_cache',
    'filmee_feed_timestamp',
    'filmee_feed_tab',
    'filmee_cache_version',
];

let activeUserId: string | null = null;
let cachedRealDialogs: Dialog[] = [];
let cachedRealReviews: Review[] = [];
let cachedSavedAt: number | null = null;
let cachedDialogsScrollPosition = 0;
let cachedReviewsScrollPosition = 0;
let cachedFeedTab: 'dialogs' | 'reviews' = 'reviews';
// Keep loaded pages only in this session. The offline record remains small and
// sanitized, while returning from a detail page can render the same feed height.
let navigationSnapshot: HomeNavigationSnapshot | null = null;
const deletedDialogs = new Set<string>();
const deletedReviews = new Set<string>();
const deletionBackups = new Map<string, PostChange & { feed: FeedItem[] }>();
const postChangeListeners = new Set<(change: PostChange) => void>();

const mergeRows = <T extends { id: string; createdAt: string }>(current: T[], restored: T[]): T[] => (
    Array.from(new Map([...current, ...restored].map(post => [post.id, post])).values())
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
);

// Old cache entries were not keyed by account. Remove them once rather than
// risk assigning another user's timeline to the currently signed-in account.
try {
    if (localStorage.getItem('filmee_feed_cache_scope') !== 'account-v1') {
        LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
        localStorage.setItem('filmee_feed_cache_scope', 'account-v1');
    }
} catch {
    // Storage can be unavailable in hardened/private browser contexts.
}

const openDatabase = (): Promise<IDBDatabase | null> => {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);

    return new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains(STORE_NAME)) {
                database.createObjectStore(STORE_NAME, { keyPath: 'userId' });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => resolve(null);
    }).catch(() => null);
};

const runTransaction = async <T>(
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> => {
    const database = await openDatabase();
    if (!database) return null;

    try {
        return await new Promise<T | null>((resolve) => {
            const transaction = database.transaction(STORE_NAME, mode);
            const request = operation(transaction.objectStore(STORE_NAME));
            request.onsuccess = () => resolve(request.result ?? null);
            request.onerror = () => resolve(null);
            transaction.onabort = () => resolve(null);
        });
    } finally {
        database.close();
    }
};

const stripLargeFields = <T extends Record<string, unknown>>(item: T): T => {
    const {
        imageUrl: _imageUrl,
        videoUrl: _videoUrl,
        movieBackdrop: _movieBackdrop,
        likedBy: _likedBy,
        repostedBy: _repostedBy,
        ...rest
    } = item;
    return rest as T;
};

const trimDialogs = (dialogs: Dialog[]) => dialogs
    .slice(0, MAX_CACHED_ITEMS)
    .map((dialog) => stripLargeFields(dialog as unknown as Record<string, unknown>) as unknown as Dialog);

const trimReviews = (reviews: Review[]) => reviews
    .slice(0, MAX_CACHED_ITEMS)
    .map((review) => stripLargeFields(review as unknown as Record<string, unknown>) as unknown as Review);

const buildFeed = (dialogs: Dialog[], reviews: Review[]): FeedItem[] => [
    ...dialogs.map((payload) => ({ type: 'dialog' as const, id: payload.id, payload })),
    ...reviews.map((payload) => ({ type: 'review_real' as const, id: payload.id, payload })),
].sort((a, b) => String(b.payload.createdAt || '').localeCompare(String(a.payload.createdAt || '')));

const resetMemory = () => {
    deletedDialogs.clear();
    deletedReviews.clear();
    deletionBackups.clear();
    navigationSnapshot = null;
    cachedRealDialogs = [];
    cachedRealReviews = [];
    cachedSavedAt = null;
    cachedDialogsScrollPosition = 0;
    cachedReviewsScrollPosition = 0;
    cachedFeedTab = 'reviews';
};

export const homeFeedStore = {
    /** Restore one account's safe timeline without overwriting newer live activity. */
    hydrate: async (userId: string): Promise<HomeFeedSnapshot | null> => {
        const navigation = homeFeedStore.getNavigationSnapshot(userId);
        if (navigation) return navigation;
        // Remounting during an in-flight deletion must retain the same shared
        // tombstones and rollback backups, even without a navigation snapshot.
        if (activeUserId === userId && cachedSavedAt && cachedSavedAt + CACHE_TTL_MS > Date.now()) {
            return homeFeedStore.getFeed();
        }
        activeUserId = userId;
        resetMemory();

        const record = await runTransaction<CachedFeedV1>('readonly', (store) => store.get(userId));
        if (activeUserId !== userId) return null;
        // Live listeners may have saved newer activity while IndexedDB opened.
        if (cachedSavedAt && cachedSavedAt + CACHE_TTL_MS > Date.now()) return homeFeedStore.getFeed();
        if (!record || record.version !== CACHE_VERSION || record.expiresAt <= Date.now()) {
            if (record) void runTransaction('readwrite', (store) => store.delete(userId));
            return null;
        }

        // Ignore an operation that completed after the user switched accounts.
        if (activeUserId !== userId) return null;

        cachedRealDialogs = record.dialogs || [];
        cachedRealReviews = record.reviews || [];
        cachedSavedAt = record.savedAt;
        return homeFeedStore.getFeed();
    },

    setActiveUser: (userId: string | null) => {
        if (activeUserId !== userId) resetMemory();
        activeUserId = userId;
    },

    getNavigationSnapshot: (userId?: string): HomeNavigationSnapshot | null => {
        if (!navigationSnapshot || !userId || activeUserId !== userId
            || navigationSnapshot.userId !== userId
            || (navigationSnapshot.savedAt ?? 0) + CACHE_TTL_MS <= Date.now()) return null;
        return navigationSnapshot;
    },

    saveNavigationSnapshot: (snapshot: HomeNavigationSnapshot) => {
        if (activeUserId !== snapshot.userId) return;
        navigationSnapshot = {
            ...snapshot,
            feed: snapshot.feed.filter((item) => withoutDeletedHomePosts(
                [item.payload], item.type === 'dialog' ? deletedDialogs : deletedReviews,
            ).length > 0),
            dialogs: withoutDeletedHomePosts(snapshot.dialogs, deletedDialogs),
            reviews: withoutDeletedHomePosts(snapshot.reviews, deletedReviews),
            pagedDialogs: withoutDeletedHomePosts(snapshot.pagedDialogs, deletedDialogs),
            pagedReviews: withoutDeletedHomePosts(snapshot.pagedReviews, deletedReviews),
        };
    },

    getDeletedPostIds: (userId?: string) => ({
        dialogs: activeUserId === userId ? deletedDialogs : new Set<string>(),
        reviews: activeUserId === userId ? deletedReviews : new Set<string>(),
    }),

    onPostChange: (callback: (change: PostChange) => void) => {
        postChangeListeners.add(callback);
        return () => { postChangeListeners.delete(callback); };
    },

    /** Keep stale listeners, loaded pages, and return-navigation caches hidden. */
    removePost: (userId: string, type: 'dialog' | 'review', postId: string) => {
        if (activeUserId !== userId) return;
        const matches = (post: Dialog | Review) => getHomePostId(post) === postId;
        const backup = {
            userId, type, postId, deleted: true,
            dialogs: type === 'dialog' ? mergeRows(cachedRealDialogs, navigationSnapshot?.dialogs ?? []).filter(matches) : [],
            reviews: type === 'review' ? mergeRows(cachedRealReviews, navigationSnapshot?.reviews ?? []).filter(matches) : [],
            pagedDialogs: type === 'dialog' ? (navigationSnapshot?.pagedDialogs ?? []).filter(matches) : [],
            pagedReviews: type === 'review' ? (navigationSnapshot?.pagedReviews ?? []).filter(matches) : [],
            feed: (navigationSnapshot?.feed ?? []).filter(item => (type === 'dialog' ? item.type === 'dialog' : item.type !== 'dialog') && matches(item.payload)),
        };
        deletionBackups.set(`${type}:${postId}`, backup);
        (type === 'dialog' ? deletedDialogs : deletedReviews).add(postId);
        if (navigationSnapshot) homeFeedStore.saveNavigationSnapshot(navigationSnapshot);
        homeFeedStore.saveFeed([], cachedRealDialogs, cachedRealReviews);
        postChangeListeners.forEach(callback => callback(backup));
    },

    restorePost: (userId: string, type: 'dialog' | 'review', postId: string) => {
        if (activeUserId !== userId) return;
        (type === 'dialog' ? deletedDialogs : deletedReviews).delete(postId);
        const backup = deletionBackups.get(`${type}:${postId}`);
        deletionBackups.delete(`${type}:${postId}`);
        if (!backup) return;
        if (navigationSnapshot) {
            const feedById = new Map([...navigationSnapshot.feed, ...backup.feed].map(item => [`${item.type}:${item.id}`, item]));
            homeFeedStore.saveNavigationSnapshot({
                ...navigationSnapshot,
                feed: Array.from(feedById.values()).sort((a, b) => String(b.payload.createdAt).localeCompare(String(a.payload.createdAt))),
                dialogs: mergeRows(navigationSnapshot.dialogs, backup.dialogs),
                reviews: mergeRows(navigationSnapshot.reviews, backup.reviews),
                pagedDialogs: mergeRows(navigationSnapshot.pagedDialogs, backup.pagedDialogs),
                pagedReviews: mergeRows(navigationSnapshot.pagedReviews, backup.pagedReviews),
            });
        }
        homeFeedStore.saveFeed([], mergeRows(cachedRealDialogs, backup.dialogs), mergeRows(cachedRealReviews, backup.reviews));
        postChangeListeners.forEach(callback => callback({ ...backup, deleted: false }));
    },

    confirmPostDeletion: (userId: string, type: 'dialog' | 'review', postId: string) => {
        if (activeUserId === userId) deletionBackups.delete(`${type}:${postId}`);
    },

    saveFeed: (_feed: FeedItem[], dialogs: Dialog[], reviews: Review[]) => {
        if (!activeUserId) return;

        const newest = [
            ...trimDialogs(withoutDeletedHomePosts(dialogs, deletedDialogs)).map((payload) => ({ type: 'dialog' as const, payload })),
            ...trimReviews(withoutDeletedHomePosts(reviews, deletedReviews)).map((payload) => ({ type: 'review' as const, payload })),
        ]
            .sort((a, b) => String(b.payload.createdAt || '').localeCompare(String(a.payload.createdAt || '')))
            .slice(0, MAX_CACHED_ITEMS);

        cachedRealDialogs = newest
            .filter((item): item is { type: 'dialog'; payload: Dialog } => item.type === 'dialog')
            .map((item) => item.payload);
        cachedRealReviews = newest
            .filter((item): item is { type: 'review'; payload: Review } => item.type === 'review')
            .map((item) => ({ ...item.payload, likedBy: [], repostedBy: [] }));
        cachedSavedAt = Date.now();

        const record: CachedFeedV1 = {
            version: CACHE_VERSION,
            userId: activeUserId,
            savedAt: cachedSavedAt,
            expiresAt: cachedSavedAt + CACHE_TTL_MS,
            dialogs: cachedRealDialogs,
            reviews: cachedRealReviews,
        };
        void runTransaction('readwrite', (store) => store.put(record));
    },

    getFeed: (): HomeFeedSnapshot => ({
        feed: buildFeed(cachedRealDialogs, cachedRealReviews),
        dialogs: cachedRealDialogs,
        reviews: cachedRealReviews,
        savedAt: cachedSavedAt,
    }),

    getCacheMetadata: () => ({
        savedAt: cachedSavedAt,
        expiresAt: cachedSavedAt ? cachedSavedAt + CACHE_TTL_MS : null,
        userId: activeUserId,
    }),

    hasCachedData: () => cachedRealDialogs.length > 0 || cachedRealReviews.length > 0,

    saveTabScrollPosition: (tab: 'dialogs' | 'reviews', position: number) => {
        if (tab === 'dialogs') cachedDialogsScrollPosition = position;
        else cachedReviewsScrollPosition = position;
    },

    getTabScrollPosition: (tab: 'dialogs' | 'reviews') => (
        tab === 'dialogs' ? cachedDialogsScrollPosition : cachedReviewsScrollPosition
    ),

    saveScrollPosition: (position: number) => {
        homeFeedStore.saveTabScrollPosition(cachedFeedTab, position);
    },

    getScrollPosition: () => homeFeedStore.getTabScrollPosition(cachedFeedTab),

    saveFeedTab: (tab: 'dialogs' | 'reviews') => {
        cachedFeedTab = tab;
    },

    getFeedTab: () => cachedFeedTab,

    clearCache: async (userId = activeUserId) => {
        if (userId) await runTransaction('readwrite', (store) => store.delete(userId));
        if (!userId || userId === activeUserId) {
            resetMemory();
            activeUserId = null;
        }
    },

    scrollToTopListeners: [] as Array<() => void>,

    onScrollToTop: (callback: () => void) => {
        homeFeedStore.scrollToTopListeners.push(callback);
        return () => {
            const index = homeFeedStore.scrollToTopListeners.indexOf(callback);
            if (index >= 0) homeFeedStore.scrollToTopListeners.splice(index, 1);
        };
    },

    emitScrollToTop: () => {
        homeFeedStore.scrollToTopListeners.forEach((callback) => callback());
    },
};
