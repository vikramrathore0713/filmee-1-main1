import type { LeaderboardApprovalQueue, LeaderboardData, LeaderboardEntry } from '../types/leaderboard';
import { LEADERBOARD_CONTEST, LEADERBOARD_APPROVER_ID, normalizeTwitterPostUrl, isRaffleMovie } from '../utils/leaderboardContest.js';
import { createHash } from 'node:crypto';
export { LEADERBOARD_CONTEST } from '../utils/leaderboardContest.js';

export interface LeaderboardDocument {
    id: string;
    createTime: string;
    data: Record<string, unknown>;
}

function isQualifyingPost(post: LeaderboardDocument, now: number) {
    const created = Date.parse(post.createTime);
    return isRaffleMovie(post.data) && !post.data.isRetweet && !post.data.isRepost && !post.data.originalId
        && Number.isFinite(created) && created >= Date.parse(LEADERBOARD_CONTEST.startsAt)
        && created < Date.parse(LEADERBOARD_CONTEST.endsAt) && created <= now;
}

function approvedReviews(reviews: LeaderboardDocument[], approvals: LeaderboardDocument[], now: number) {
    const posts = new Map(reviews.map(review => [review.id, review]));
    return new Map(approvals.filter(approval => {
        const post = posts.get(approval.id);
        const data = approval.data;
        const approved = Date.parse(String(data.approvedAt || ''));
        return post && data.reviewId === post.id && data.userId === post.data.userId
            && data.contestId === LEADERBOARD_CONTEST.id && data.approvedBy === LEADERBOARD_APPROVER_ID
            && data.followedAccount === true && data.sharedCardWithLink === true && data.taggedAccount === true
            && data.contentHash === reviewContentHash(post)
            && normalizeTwitterPostUrl(String(data.socialPostUrl || '')) !== null
            && Number.isFinite(approved) && approved >= Date.parse(post.createTime) && approved <= now;
    }).map(approval => [approval.id, approval]));
}

export function reviewContentHash(post: LeaderboardDocument) {
    const data = post.data;
    const content = [
        data.movieId || '', data.movieTitle || '', data.mediaType || 'movie', data.text || '', data.rating || 0, Boolean(data.isSpoiler),
    ];
    // Keep existing reaction approval hashes stable, but treat a method switch as an edit.
    if (data.ratingMode === 'stars') content.push('stars');
    return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}

export function buildLeaderboard(
    users: LeaderboardDocument[], reviews: LeaderboardDocument[],
    { now = Date.now(), memberId = '', approvals = [] }: { now?: number; memberId?: string; approvals?: LeaderboardDocument[] } = {},
): LeaderboardData {
    const start = Date.parse(LEADERBOARD_CONTEST.startsAt);
    const end = Date.parse(LEADERBOARD_CONTEST.endsAt);
    const state = now < start ? 'upcoming' : now < end ? 'live' : 'closed';
    const members = new Map<string, LeaderboardEntry & { reachedAt: number }>();
    for (const { id, data } of users) {
        if (!id || typeof data.username !== 'string' || !data.username.trim()
            || data.isProfileSetup === false || data.isSuspended === true || data.isShadowBanned === true) continue;
        members.set(id, {
            userId: id, username: data.username, displayName: String(data.displayName || data.username),
            avatar: typeof data.profileImageUrl === 'string' ? data.profileImageUrl : undefined,
            rank: 0, reviews: 0, pendingReviews: 0, points: 0, reachedAt: 0,
        });
    }
    const approved = approvedReviews(reviews, approvals, now);
    const count = (posts: LeaderboardDocument[]) => {
        const seen = new Set<string>();
        for (const post of posts) {
            if (seen.has(post.id)) continue;
            seen.add(post.id);
            const data = post.data;
            // Firestore createTime is server-owned. A supplied/edited createdAt cannot backdate points.
            const created = Date.parse(post.createTime);
            if (!isQualifyingPost(post, now)) continue;
            const member = typeof data.userId === 'string' ? members.get(data.userId) : undefined;
            if (!member) continue;
            if (!approved.has(post.id)) { member.pendingReviews += 1; continue; }
            member.reviews += 1;
            member.points = 10;
            member.reviewId = post.id;
            member.reachedAt = Math.max(member.reachedAt, created);
        }
    };
    if (state !== 'upcoming') {
        count(reviews);
    }
    // The public list includes only approved participants. Pending reviews are
    // retained in the owner queue and the member’s own status. One approved member gets one entry, regardless of review count.
    const participants = [...members.values()].filter(member => member.reviews + member.pendingReviews > 0)
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'en') || a.userId.localeCompare(b.userId, 'en'))
        .map(({ reachedAt: _reachedAt, ...member }) => member);
    const own = participants.find(member => member.userId === memberId)
        || (members.has(memberId) ? (({ reachedAt: _reachedAt, ...member }) => member)(members.get(memberId)!) : null);
    return {
        contestId: LEADERBOARD_CONTEST.id, startsAt: LEADERBOARD_CONTEST.startsAt,
        endsAt: LEADERBOARD_CONTEST.endsAt, state, updatedAt: new Date(now).toISOString(),
        participants: participants.filter(member => member.reviews > 0).length, approvedParticipants: participants.filter(member => member.reviews > 0).length,
        entries: participants.filter(member => member.reviews > 0), member: own,
    };
}

export function buildApprovalQueue(
    users: LeaderboardDocument[], reviews: LeaderboardDocument[], approvals: LeaderboardDocument[],
    { now = Date.now(), offset = 0 }: { now?: number; offset?: number } = {},
): LeaderboardApprovalQueue {
    const members = new Map(users.filter(user => !user.data.isSuspended && !user.data.isShadowBanned && user.data.isProfileSetup !== false).map(user => [user.id, user.data]));
    const approved = approvedReviews(reviews, approvals, now);
    const unique = new Map(reviews.map(review => [review.id, review]));
    const eligible = [...unique.values()].filter(review => isQualifyingPost(review, now) && members.has(String(review.data.userId))).sort((a, b) => b.createTime.localeCompare(a.createTime) || a.id.localeCompare(b.id));
    return {
        total: eligible.length, pending: eligible.filter(review => !approved.has(review.id)).length,
        updatedAt: new Date(now).toISOString(),
        reviews: eligible.slice(offset, offset + 50).map(review => {
            const member = members.get(String(review.data.userId))!;
            return {
                id: review.id, userId: String(review.data.userId), displayName: String(member.displayName || member.username),
                username: String(member.username), movieTitle: String(review.data.movieTitle || 'Untitled'),
                publishedAt: review.createTime, contentHash: reviewContentHash(review), approved: approved.has(review.id),
                socialPostUrl: approved.has(review.id) ? String(approved.get(review.id)!.data.socialPostUrl) : null,
            };
        }),
    };
}

const FIELDS = {
    users: ['username', 'displayName', 'profileImageUrl', 'isProfileSetup', 'isSuspended', 'isShadowBanned'],
    reviews: ['userId', 'isRetweet', 'isRepost', 'originalId', 'movieId', 'movieTitle', 'mediaType', 'text', 'rating', 'ratingMode', 'isSpoiler'],
    leaderboard_approvals: ['reviewId', 'userId', 'contestId', 'approvedBy', 'approvedAt', 'socialPostUrl', 'contentHash', 'followedAccount', 'sharedCardWithLink', 'taggedAccount'],
} as const;

function decodeField(value: Record<string, unknown>): unknown {
    if (value.integerValue !== undefined) return Number(value.integerValue);
    return value.stringValue ?? value.timestampValue ?? value.booleanValue ?? value.doubleValue ?? null;
}

/** Read only public fields permitted by the existing Firestore rules. Never return emails or auth data. */
export async function readLeaderboardDocuments(
    collection: keyof typeof FIELDS,
    { projectId, apiKey, signal, fetchImpl = fetch }: {
        projectId: string; apiKey: string; signal: AbortSignal; fetchImpl?: typeof fetch;
    },
): Promise<LeaderboardDocument[]> {
    const documents: LeaderboardDocument[] = [];
    const seenTokens = new Set<string>();
    let pageToken = '';
    do {
        const url = new URL(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${collection}`);
        url.searchParams.set('key', apiKey);
        url.searchParams.set('pageSize', '1000');
        FIELDS[collection].forEach(field => url.searchParams.append('mask.fieldPaths', field));
        if (pageToken) url.searchParams.set('pageToken', pageToken);
        const response = await fetchImpl(url, { signal });
        if (!response.ok) throw new Error(`Leaderboard source unavailable (${response.status})`);
        const payload = await response.json();
        if (!Array.isArray(payload.documents) && payload.documents !== undefined) throw new Error('Invalid leaderboard source');
        for (const document of payload.documents || []) {
            documents.push({
                id: String(document.name || '').split('/').pop() || '', createTime: document.createTime || '',
                data: Object.fromEntries(Object.entries(document.fields || {}).map(([key, value]) => [key, decodeField(value as Record<string, unknown>)])),
            });
        }
        pageToken = payload.nextPageToken || '';
        if (pageToken && seenTokens.has(pageToken)) throw new Error('Repeated leaderboard page');
        seenTokens.add(pageToken);
    } while (pageToken);
    return documents;
}

type Sources = { users: LeaderboardDocument[]; reviews: LeaderboardDocument[] };
let cached: { key: string; loadedAt: number; sources: Sources } | undefined;
let pending: { key: string; work: Promise<Sources> } | undefined;

export async function getLeaderboardSources(projectId: string, apiKey: string): Promise<Sources> {
    const upcoming = Date.now() < Date.parse(LEADERBOARD_CONTEST.startsAt);
    const key = `${projectId}:${apiKey}:${upcoming}`;
    if (cached?.key === key && Date.now() - cached.loadedAt < 30_000) return cached.sources;
    if (pending?.key === key) return pending.work;
    const work = (async () => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12_000);
        try {
            const collections: Array<'users' | 'reviews'> = upcoming ? ['users'] : ['users', 'reviews'];
            const results = await Promise.allSettled(collections.map(collection => (
                readLeaderboardDocuments(collection, { projectId, apiKey, signal: controller.signal })
            )));
            const failure = results.find(result => result.status === 'rejected');
            if (failure?.status === 'rejected') throw failure.reason;
            const [users, reviews = []] = results.map(result => (result as PromiseFulfilledResult<LeaderboardDocument[]>).value);
            const sources = { users, reviews };
            cached = { key, sources, loadedAt: Date.now() };
            return sources;
        } finally {
            clearTimeout(timeout);
            if (pending?.work === work) pending = undefined;
        }
    })();
    pending = { key, work };
    return work;
}
