/**
 * Feed Diversity Utilities
 * 
 * Prevents users from monopolizing the feed by limiting consecutive posts
 * from the same user. Only the 2 most recent posts from a user appear
 * consecutively; excess posts are pushed down and interleaved with others.
 */

import { FeedItem, Dialog, Review } from '../types';

export type FeedViewerIdentity = {
    userId?: string | null;
    username?: string | null;
};

type RepostableFeedPost = Dialog | Review;

const normalizeIdentity = (value?: string | null): string => value?.trim().toLowerCase() || '';

/** Return whether a repost wrapper belongs to the current feed viewer. */
export function isViewerOwnedRepost(
    post: RepostableFeedPost,
    viewer: FeedViewerIdentity,
): boolean {
    if (!post.isRetweet) return false;

    const viewerId = normalizeIdentity(viewer.userId);
    const reposterId = normalizeIdentity(post.retweetedByUserId);
    if (viewerId && reposterId) return viewerId === reposterId;

    const viewerUsername = normalizeIdentity(viewer.username);
    const reposterUsername = normalizeIdentity(post.retweetedByUsername);
    return Boolean(viewerUsername && reposterUsername && viewerUsername === reposterUsername);
}

const canonicalPostId = (post: RepostableFeedPost): string => (
    post.isRetweet && post.originalId ? post.originalId : post.id
);

/**
 * Keep an already available canonical card in place instead of replacing it
 * with the viewer's freshly-created repost wrapper. A sole wrapper is retained
 * so bounded feed windows never hide otherwise unavailable content.
 *
 * Input order is preserved. Dialogs and reviews should be passed separately so
 * equal document ids from different collections never share a canonical key.
 */
export function anchorViewerRepostCopies<T extends RepostableFeedPost>(
    posts: T[],
    viewer: FeedViewerIdentity,
): T[] {
    const anchoredCanonicalIds = new Set(posts
        .filter((post) => !isViewerOwnedRepost(post, viewer))
        .map(canonicalPostId));

    return posts.filter((post) => (
        !isViewerOwnedRepost(post, viewer)
        || !anchoredCanonicalIds.has(canonicalPostId(post))
    ));
}

/**
 * Get the userId or username from a feed item for comparison
 */
function getUserIdentifier(item: FeedItem): string {
    if (item.type === 'dialog') {
        const d = item.payload as Dialog;
        if (d.isRetweet) {
            return (d.retweetedByUsername || d.retweetedByUserId || '').toLowerCase();
        }
        return (d.username || d.user || '').toLowerCase();
    } else if (item.type === 'review_real') {
        const r = item.payload as Review;
        if (r.isRetweet) {
            return (r.retweetedByUsername || r.retweetedByUserId || '').toLowerCase();
        }
        return (r.userUsername || '').toLowerCase();
    }
    return '';
}

/**
 * Keep one timeline entry per canonical post. The input is expected newest-first,
 * so a fresh repost wrapper wins over the older original and carries its label.
 */
export function dedupeCanonicalFeedItems(feed: FeedItem[]): FeedItem[] {
    const seen = new Set<string>();

    return feed.filter((item) => {
        const payload = item.payload as Dialog | Review;
        const contentType = item.type === 'dialog' ? 'dialog' : 'review';
        const canonicalId = payload.isRetweet && payload.originalId ? payload.originalId : item.id;
        const key = `${contentType}:${canonicalId}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

/**
 * Apply feed diversity by limiting consecutive posts from the same user.
 * 
 * Strategy:
 * - Walk through the feed in chronological order (newest first)
 * - Allow max 2 consecutive posts from the same user
 * - Excess posts are deferred (queued)
 * - When we switch to a different user, add their post first, THEN release queued posts
 * - This ensures newer posts always appear before older deferred posts
 * 
 * @param feed - Chronologically sorted feed items (newest first)
 * @param maxConsecutive - Maximum consecutive posts allowed per user (default: 2)
 * @returns Diversified feed with the same items
 */
export function applyFeedDiversity(feed: FeedItem[], maxConsecutive: number = 2): FeedItem[] {
    if (feed.length <= maxConsecutive) {
        return feed;
    }

    const result: FeedItem[] = [];
    const deferredQueue: FeedItem[] = []; // Queued posts waiting to be inserted

    let lastAddedUser = '';
    let consecutiveCount = 0;

    for (const item of feed) {
        const userId = getUserIdentifier(item);

        if (userId === lastAddedUser) {
            consecutiveCount++;
            if (consecutiveCount > maxConsecutive) {
                // Defer this post - it will be inserted later
                deferredQueue.push(item);
                continue;
            }
        } else {
            // Different user - add their post first
            lastAddedUser = userId;
            consecutiveCount = 1;
        }

        // Add the current item
        result.push(item);

        // AFTER adding this item, try to release ONE deferred post from a DIFFERENT user
        // This keeps deferred items AFTER the newer content
        if (deferredQueue.length > 0) {
            // Find a deferred item from a different user than what we just added
            const releaseIndex = deferredQueue.findIndex(d => getUserIdentifier(d) !== userId);
            if (releaseIndex !== -1) {
                const released = deferredQueue.splice(releaseIndex, 1)[0];
                result.push(released);

                // Update tracking - we just added from a different user
                lastAddedUser = getUserIdentifier(released);
                consecutiveCount = 1;
            }
        }
    }

    // Append remaining deferred posts at the end
    // Try to space them out to avoid consecutive posts from same user
    while (deferredQueue.length > 0) {
        const item = deferredQueue.shift()!;
        const userId = getUserIdentifier(item);

        // Check if adding at the end would create consecutive violation
        let endConsecutive = 0;
        for (let i = result.length - 1; i >= 0 && getUserIdentifier(result[i]) === userId; i--) {
            endConsecutive++;
        }

        if (endConsecutive < maxConsecutive) {
            // Safe to add at the end
            result.push(item);
        } else {
            // Need to find another position - search from end backwards
            let inserted = false;
            for (let i = result.length - 1; i >= 0; i--) {
                let consecutiveBefore = 0;
                let consecutiveAfter = 0;

                for (let j = i - 1; j >= 0 && getUserIdentifier(result[j]) === userId; j--) {
                    consecutiveBefore++;
                }
                for (let j = i; j < result.length && getUserIdentifier(result[j]) === userId; j++) {
                    consecutiveAfter++;
                }

                if (consecutiveBefore + 1 + consecutiveAfter <= maxConsecutive) {
                    result.splice(i, 0, item);
                    inserted = true;
                    break;
                }
            }

            if (!inserted) {
                result.push(item);
            }
        }
    }

    return result;
}
