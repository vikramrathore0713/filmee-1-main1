import { describe, expect, it, vi } from 'vitest';
import { buildApprovalQueue, buildLeaderboard, LEADERBOARD_CONTEST, readLeaderboardDocuments, reviewContentHash, type LeaderboardDocument } from '../server/leaderboard';
import { LEADERBOARD_APPROVER_ID, normalizeTwitterPostUrl } from '../utils/leaderboardContest';
import handler from '../api/leaderboard';

const start = Date.parse(LEADERBOARD_CONTEST.startsAt);
const end = Date.parse(LEADERBOARD_CONTEST.endsAt);
const member = (id: string, extra = {}): LeaderboardDocument => ({ id, createTime: '2026-10-01T00:00:00Z', data: { username: id, displayName: `Member ${id}`, isProfileSetup: true, ...extra } });
const post = (id: string, userId: string, time = start + 1000, extra = {}): LeaderboardDocument => ({ id, createTime: new Date(time).toISOString(), data: { userId, movieTitle: 'King', text: 'A review', rating: 4, ...extra } });
const approval = (review: LeaderboardDocument, extra = {}): LeaderboardDocument => ({ id: review.id, createTime: new Date(end + 100).toISOString(), data: {
    reviewId: review.id, userId: review.data.userId, contestId: LEADERBOARD_CONTEST.id,
    approvedBy: LEADERBOARD_APPROVER_ID, approvedAt: new Date(end + 100).toISOString(), socialPostUrl: 'https://x.com/filmfan/status/1234567890', contentHash: reviewContentHash(review), ...extra,
} });
const rank = (users: LeaderboardDocument[], reviews: LeaderboardDocument[], options = {}) => buildLeaderboard(users, reviews, { now: end + 1000, approvals: reviews.map(review => approval(review)), ...options });

describe('launch leaderboard scoring', () => {
    it('counts approved originals in the inclusive launch and exclusive close window using server time', () => {
        const reviews = [post('launch', 'a', start), post('before', 'a', start - 1), post('last', 'a', end - 1), post('late', 'a', end),
            post('future', 'a', end + 1, { createdAt: new Date(start).toISOString() }), post('repost', 'a', start + 1, { isRetweet: true }),
            post('copy', 'a', start + 1, { originalId: 'launch' }), post('unknown', 'missing')];
        expect(rank([member('a')], reviews).entries[0]).toMatchObject({ reviews: 2, points: 20, rank: 1 });
    });
    it('shows no points or rankings before launch', () => {
        expect(rank([member('a')], [post('r', 'a')], { now: start - 1, memberId: 'a' })).toMatchObject({ entries: [], participants: 0, state: 'upcoming', member: { points: 0, rank: 0 } });
    });
    it('keeps reviews pending until the owner approves them', () => {
        const result = rank([member('a')], [post('r', 'a')], { approvals: [], memberId: 'a' });
        expect(result.entries).toEqual([]);
        expect(result.member).toMatchObject({ points: 0, reviews: 0, pendingReviews: 1 });
    });
    it.each([
        { approvedBy: 'a' }, { contestId: 'wrong' }, { userId: 'wrong' }, { reviewId: 'wrong' },
        { socialPostUrl: 'javascript:alert(1)' }, { approvedAt: 'invalid' }, { approvedAt: new Date(end + 2000).toISOString() },
        { contentHash: 'wrong' }, { approvedAt: new Date(start - 1).toISOString() },
    ])('rejects forged or invalid approval %j', extra => {
        const review = post('r', 'a');
        expect(rank([member('a')], [review], { approvals: [approval(review, extra)] }).entries).toEqual([]);
    });
    it('does not count duplicate reads or suspended/incomplete members', () => {
        const r = post('r', 'a');
        const result = rank([member('a'), member('hidden', { isSuspended: true }), member('shadow', { isShadowBanned: true }), member('incomplete', { isProfileSetup: false })], [r, r, post('h', 'hidden'), post('s', 'shadow'), post('i', 'incomplete')]);
        expect(result.entries).toHaveLength(1);
        expect(result.entries[0]).toMatchObject({ points: 10, reviews: 1 });
    });
    it('ranks by points then earlier qualifying publication, with a stable final tie', () => {
        const result = rank(['a', 'b', 'c', 'd'].map(id => member(id)), [post('ra', 'a', start + 2000), post('rb', 'b', start + 1000), post('rc', 'c', start + 1000), post('d1', 'd'), post('d2', 'd')]);
        expect(result.entries.map(m => m.userId)).toEqual(['d', 'b', 'c', 'a']);
        expect(result.entries.map(m => m.rank)).toEqual([1, 2, 3, 4]);
    });
    it('returns top 10 plus the own member outside the top 10 and no private profile fields', () => {
        const users = Array.from({ length: 12 }, (_, i) => member(`u${i}`, { email: 'private@example.test', password: 'secret' }));
        const result = rank(users, users.map((u, i) => post(`r${i}`, u.id, start + i)), { memberId: 'u11' });
        expect(result.entries).toHaveLength(10);
        expect(result.participants).toBe(12);
        expect(result.member).toMatchObject({ userId: 'u11', rank: 12, points: 10 });
        expect(JSON.stringify(result)).not.toMatch(/private@example|secret|reachedAt|socialPostUrl/);
    });
    it('removes points for deletion, revocation and edits, while likes do not invalidate approval', () => {
        const review = post('r', 'a'); const approved = [approval(review)];
        expect(rank([member('a')], [review]).entries[0].points).toBe(10);
        expect(rank([member('a')], [], { approvals: approved }).entries).toEqual([]);
        expect(rank([member('a')], [review], { approvals: [] }).entries).toEqual([]);
        expect(rank([member('a')], [{ ...review, data: { ...review.data, text: 'Edited text' } }], { approvals: approved }).entries).toEqual([]);
        expect(rank([member('a')], [{ ...review, data: { ...review.data, likes: 100 } }], { approvals: approved }).entries[0].points).toBe(10);
    });
    it('preserves legacy reaction approval but invalidates a switch to the same numeric star value', () => {
        const review = post('r', 'a');
        const approved = [approval(review)];
        expect(rank([member('a')], [{ ...review, data: { ...review.data, ratingMode: 'reaction' } }], { approvals: approved }).entries[0].points).toBe(10);
        const stars = { ...review, data: { ...review.data, ratingMode: 'stars' } };
        expect(rank([member('a')], [stars], { approvals: approved }).entries).toEqual([]);
        expect(rank([member('a')], [stars]).entries[0].points).toBe(10);
    });
    it('keeps the contest live through the last millisecond of December 10 in India', () => {
        expect(rank([], [], { now: end - 1 }).state).toBe('live'); expect(rank([], [], { now: end }).state).toBe('closed');
        const format = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' });
        expect(format.format(start)).toBe('31/10/2026, 00:00'); expect(format.format(end)).toBe('11/12/2026, 00:00');
    });
    it('does not trust an approval-like field written into a review', () => {
        expect(rank([member('a')], [post('r', 'a', start, { leaderboardApproval: true, points: 1000 })], { approvals: [] }).entries).toEqual([]);
    });
    it('builds a queue only from eligible originals and current approval status', () => {
        const r = post('r', 'a');
        expect(buildApprovalQueue([member('a')], [r, r, post('old', 'a', start - 1), post('copy', 'a', start, { isRetweet: true })], [approval(r)], { now: end + 1000 }))
            .toMatchObject({ total: 1, pending: 0, reviews: [{ id: 'r', approved: true }] });
    });
    it('paginates every eligible approval instead of hiding reviews beyond the first page', () => {
        const posts = Array.from({ length: 55 }, (_, i) => post(`r${i}`, 'a', start + i));
        const result = buildApprovalQueue([member('a')], posts, [], { now: end + 1000, offset: 50 });
        expect(result).toMatchObject({ total: 55, pending: 55 }); expect(result.reviews).toHaveLength(5);
    });
});

describe('leaderboard source reads and post URLs', () => {
    it('preserves fractional ratings so a rating edit invalidates an earlier approval', async () => {
        const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ documents: [
            { name: 'projects/test/databases/(default)/documents/reviews/r', createTime: new Date(start).toISOString(), fields: { userId: { stringValue: 'a' }, rating: { doubleValue: 3.5 } } },
        ] }) });
        const [review] = await readLeaderboardDocuments('reviews', { projectId: 'test-project', apiKey: 'test-key', signal: new AbortController().signal, fetchImpl });
        expect(review.data.rating).toBe(3.5);
        const approved = approval(review);
        expect(rank([member('a')], [{ ...review, data: { ...review.data, rating: 4.5 } }], { approvals: [approved] }).entries).toEqual([]);
    });
    it('follows pagination and requests only public fields', async () => {
        const fetchImpl = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ documents: [{ name: 'projects/test/databases/(default)/documents/users/a', createTime: '2026-10-01T00:00:00Z', fields: { username: { stringValue: 'a' }, isSuspended: { booleanValue: false } } }], nextPageToken: 'next' }) })
            .mockResolvedValueOnce({ ok: true, json: async () => ({ documents: [] }) });
        const result = await readLeaderboardDocuments('users', { projectId: 'test-project', apiKey: 'test-key', signal: new AbortController().signal, fetchImpl });
        expect(result[0]).toMatchObject({ id: 'a', data: { username: 'a', isSuspended: false } });
        expect((fetchImpl.mock.calls[0][0] as URL).searchParams.getAll('mask.fieldPaths')).not.toContain('email');
        expect((fetchImpl.mock.calls[1][0] as URL).searchParams.get('pageToken')).toBe('next');
    });
    it('rejects a failed page and repeated tokens instead of returning partial scores', async () => {
        const options = { projectId: 'test-project', apiKey: 'test-key', signal: new AbortController().signal };
        await expect(readLeaderboardDocuments('reviews', { ...options, fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 503 }) })).rejects.toThrow('unavailable');
        await expect(readLeaderboardDocuments('reviews', { ...options, fetchImpl: vi.fn().mockResolvedValue({ ok: true, json: async () => ({ documents: [], nextPageToken: 'same' }) }) })).rejects.toThrow('Repeated');
    });
    it('rejects writes to the ranking endpoint', async () => {
        const response = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
        await handler({ method: 'POST' }, response); expect(response.status).toHaveBeenCalledWith(405);
    });
    it('normalizes genuine Twitter post URLs and rejects lookalikes and unrelated pages', () => {
        expect(normalizeTwitterPostUrl('https://twitter.com/filmfan/status/12345?s=20')).toBe('https://x.com/filmfan/status/12345');
        for (const url of ['https://evil-x.com/fan/status/123', 'http://x.com/fan/status/123', 'https://x.com/fan', 'https://x.com@evil.com/fan/status/123', 'javascript:alert(1)']) expect(normalizeTwitterPostUrl(url)).toBeNull();
    });
});
