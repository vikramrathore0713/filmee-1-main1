import type { Dialog, Review } from '../types';

type Post = Dialog | Review;

function getAuthorUsername(post: Post): string | undefined {
    return 'userUsername' in post ? post.userUsername : post.username;
}

/** A repost's document owner can be its reposter, rather than its content author. */
export function getOriginalPostAuthorId(post: Post): string | undefined {
    if (!post.isRetweet) return post.userId;
    if (post.originalAuthorId) return post.originalAuthorId;
    return post.userId !== post.retweetedByUserId ? post.userId : undefined;
}

export function isOriginalPostAuthor(post: Post, viewerId?: string, viewerUsername?: string): boolean {
    if (!viewerId || (post.isRetweet && !post.originalId)) return false;

    const authorId = getOriginalPostAuthorId(post);
    const authorUsername = getAuthorUsername(post);
    if (!authorId) return Boolean(authorUsername && viewerUsername === authorUsername);
    if (viewerId !== authorId) return false;

    // Old repost copies can have the reposter's userId without either identity
    // hint. Require the displayed author's username as well in that case.
    return !post.isRetweet || Boolean(post.originalAuthorId || post.retweetedByUserId)
        || Boolean(authorUsername && viewerUsername === authorUsername);
}

/** Preserve the displayed repost while directing author actions to its original. */
export function getOriginalPostForAction<T extends Post>(post: T): T {
    return post.isRetweet && post.originalId
        ? { ...post, id: post.originalId, userId: getOriginalPostAuthorId(post) } as T
        : post;
}
