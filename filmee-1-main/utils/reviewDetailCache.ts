import type { Review, Comment } from '../types';
import { mockDb } from '../mockDb';
import { getCanonicalReviewId } from './reviewLinks';
import { getOriginalPostForAction } from './postOwnership';
import { withDeadline } from './asyncRequest';

/** Session-only LRU resources. Only opening a review starts database reads. */
function resourceCache<T>(limit: number, ttl = 30_000, merge?: (server: T, current: T, original: T | undefined) => T) {
    const entries = new Map<string, { value: T; time: number; version: number }>();
    const pending = new Map<string, Promise<T>>();
    let version = 0;
    let epoch = 0;
    const put = (key: string, value: T, validated = true) => {
        const previous = entries.get(key);
        entries.delete(key);
        entries.set(key, { value, time: validated ? Date.now() : previous?.time ?? 0, version: ++version });
        while (entries.size > limit) entries.delete(entries.keys().next().value!);
        return value;
    };
    const peek = (key: string) => {
        const entry = entries.get(key);
        if (entry) { entries.delete(key); entries.set(key, entry); }
        return entry?.value;
    };
    return { put, peek,
        load(key: string, read: () => Promise<T>, force = false): Promise<T> {
            const entry = entries.get(key);
            if (!force && entry && Date.now() - entry.time < ttl) return Promise.resolve(peek(key)!);
            const existing = pending.get(key);
            if (existing) return existing;
            if (pending.size >= 8) return Promise.reject(new Error('Background resource limit reached'));
            const requestEpoch = epoch;
            const originalVersion = entry?.version;
            const request = withDeadline(Promise.resolve().then(read), { timeoutMs: 12_000 }).then(value => {
                if (requestEpoch !== epoch) return value;
                const current = entries.get(key);
                // An optimistic action or a newer feed snapshot wins over an old read.
                if (current && current.version !== originalVersion) return put(key, merge ? merge(value, current.value, entry?.value) : current.value);
                return put(key, value);
            }).finally(() => { if (pending.get(key) === request) pending.delete(key); });
            pending.set(key, request);
            return request;
        },
        clear() { ++epoch; entries.clear(); pending.clear(); },
    };
}

const reviews = resourceCache<Review | null>(32, 30_000, (server, current, original) => {
    if (!server || !current || !original) return server;
    const merged = { ...server };
    for (const key of Object.keys(current) as (keyof Review)[]) {
        if (current[key] !== original[key]) Object.assign(merged, { [key]: current[key] });
    }
    return merged;
});
const replies = resourceCache<Comment[]>(16);
const authors = resourceCache<{ reviewsCount: number; badge: 'bronze' | 'silver' | 'blue' | 'gold' | null }>(48, 120_000);
const feedSeeds = resourceCache<Review>(32);
function sameSeed(left: unknown, right: unknown): boolean {
    if (Object.is(left, right)) return true;
    if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
    const a = left as Record<string, unknown>, b = right as Record<string, unknown>;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length
        && keys.every(key => Object.hasOwn(b, key) && sameSeed(a[key], b[key]));
}
let viewer: string | undefined;
function scope() {
    const next = mockDb.currentUser?.id ?? 'guest';
    if (viewer !== next) { reviews.clear(); replies.clear(); authors.clear(); feedSeeds.clear(); viewer = next; }
}

export function rememberReview(review: Review, validated = false) {
    scope();
    return reviews.put(getCanonicalReviewId(review), getOriginalPostForAction(review), validated)!;
}
export function primeReview(review: Review) {
    scope();
    const id = getCanonicalReviewId(review);
    if (!feedSeeds.peek(id)) feedSeeds.put(id, review);
    if (!reviews.peek(id)) rememberReview(review);
}
/** The unchanged retained card must not overwrite refreshed content or local actions. */
export function seedReviewForOpen(review: Review) {
    scope();
    const id = getCanonicalReviewId(review);
    const cached = reviews.peek(id);
    if (cached && sameSeed(feedSeeds.peek(id), review)) return cached;
    feedSeeds.put(id, review);
    return rememberReview(review);
}
export function getCachedReview(id: string) { scope(); return reviews.peek(id) ?? null; }
export function revalidateReview(id: string, force = false) { scope(); return reviews.load(id, () => mockDb.getReview(id), force); }
export function getCachedReplies(id: string) { scope(); return replies.peek(id); }
export function rememberReplies(id: string, comments: Comment[]) { scope(); replies.put(id, comments); }
export function loadReviewReplies(id: string, force = false) { scope(); return replies.load(id, () => mockDb.getComments(id), force); }
export function loadReviewAuthor(username: string) {
    scope();
    return authors.load(username, async () => {
        const [stats, user] = await Promise.all([mockDb.getUserStats(username), mockDb.getUserByUsername(username)]);
        return { reviewsCount: stats.reviewsCount || 0, badge: user?.verificationBadge || null };
    });
}
export function clearReviewDetailCache() { reviews.clear(); replies.clear(); authors.clear(); feedSeeds.clear(); viewer = undefined; }
