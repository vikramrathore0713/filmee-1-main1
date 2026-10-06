import type { Dialog, Review } from '../types';
import { isViewerOwnedRepost, type FeedViewerIdentity } from './feedDiversityUtils';

export interface RepostActivityUpdate {
    collection: 'dialogs' | 'reviews';
    userId: string;
    username: string;
    originalId: string;
    enabled: boolean;
    changedAt: string;
    repostedBy: string[];
    repost: Dialog | Review | null;
    undoBefore?: string;
}

const eventName = 'filmee:repost-updated';
const updatesByUser = new Map<string, Map<string, RepostActivityUpdate>>();

export const getRepostActivityUpdates = (userId: string | null | undefined, collection: RepostActivityUpdate['collection']) => (
    new Map(Array.from(updatesByUser.get(userId ?? '')?.values() ?? [])
        .filter(update => update.collection === collection).map(update => [update.originalId, update]))
);

/** Published after a successful write, so retained/paged views can reconcile it. */
export const publishRepostActivity = (update: RepostActivityUpdate): void => {
    const updates = updatesByUser.get(update.userId) ?? new Map<string, RepostActivityUpdate>();
    const key = `${update.collection}:${update.originalId}`;
    update = { ...update, undoBefore: update.enabled ? updates.get(key)?.undoBefore : update.changedAt };
    updates.delete(key);
    updates.set(key, update);
    if (updates.size > 100) updates.delete(updates.keys().next().value!);
    updatesByUser.set(update.userId, updates);
    if (updatesByUser.size > 4) updatesByUser.delete(updatesByUser.keys().next().value!);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(eventName, { detail: update }));
};

export const subscribeToRepostActivity = (callback: (update: RepostActivityUpdate) => void): (() => void) => {
    const listener = (event: Event) => callback((event as CustomEvent<RepostActivityUpdate>).detail);
    window.addEventListener(eventName, listener);
    return () => window.removeEventListener(eventName, listener);
};

/** An old live/page request must not restore a wrapper undone during its read. */
export function reconcileRepostActivity<T extends Dialog | Review>(
    posts: T[], updates: ReadonlyMap<string, RepostActivityUpdate>, viewer: FeedViewerIdentity,
): T[] {
    return posts.flatMap(post => {
        const canonicalId = post.isRetweet && post.originalId ? post.originalId : post.id;
        const update = updates.get(canonicalId);
        if (!update || update.userId !== viewer.userId) return [post];
        const undoBefore = update.undoBefore ?? (!update.enabled ? update.changedAt : undefined);
        if (undoBefore && isViewerOwnedRepost(post, viewer) && post.createdAt <= undoBefore) return [];
        return [post];
    });
}

/** An authoritative original can confirm Undo even if its wrapper is paginated. */
export function withoutUnrepostedViewerCopies<T extends Dialog | Review>(posts: T[], live: T[], viewer: FeedViewerIdentity): T[] {
    if (!viewer.userId) return posts;
    const undone = new Set(live.filter(post => !post.isRetweet && !post.repostedBy?.includes(viewer.userId!)).map(post => post.id));
    return posts.filter(post => !isViewerOwnedRepost(post, viewer) || !undone.has(post.originalId ?? ''));
}
