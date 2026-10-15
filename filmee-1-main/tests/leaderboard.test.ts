import { describe, expect, it, vi } from 'vitest';
import { buildApprovalQueue, buildLeaderboard, LEADERBOARD_CONTEST, readLeaderboardDocuments, reviewContentHash, type LeaderboardDocument } from '../server/leaderboard';
import { LEADERBOARD_APPROVER_ID, normalizeTwitterPostUrl } from '../utils/leaderboardContest';
import handler from '../api/leaderboard';

const start = Date.parse(LEADERBOARD_CONTEST.startsAt);
const end = Date.parse(LEADERBOARD_CONTEST.endsAt);
const member = (id: string, extra = {}): LeaderboardDocument => ({ id, createTime: '2026-10-01T00:00:00Z', data: { username: id, displayName: `Member ${id}`, isProfileSetup: true, ...extra } });
const post = (id: string, userId: string, time = start + 1000, extra = {}): LeaderboardDocument => ({ id, createTime: new Date(time).toISOString(), data: { userId, movieId: '656908', movieTitle: 'Ramayana', text: 'A review', rating: 4, ...extra } });
const approval = (review: LeaderboardDocument, extra = {}): LeaderboardDocument => ({ id: review.id, createTime: new Date(end + 100).toISOString(), data: {
    reviewId: review.id, userId: review.data.userId, contestId: LEADERBOARD_CONTEST.id,
    approvedBy: LEADERBOARD_APPROVER_ID, followedAccount: true, taggedAccount: true, sharedCardWithLink: true, approvedAt: new Date(end + 100).toISOString(), socialPostUrl: 'https://x.com/filmfan/status/1234567890', contentHash: reviewContentHash(review), ...extra,
} });
const rank = (users: LeaderboardDocument[], reviews: LeaderboardDocument[], options = {}) => buildLeaderboard(users, reviews, { now: end + 1000, approvals: reviews.map(review => approval(review)), ...options });

describe('Ramayana raffle eligibility and equal entries', () => {
    it('uses server publication time and includes only original Ramayana movie reviews within Nov 4–30 EST', () => {
        const reviews = [post('start', 'a', start), post('last', 'a', end - 1), post('early', 'b', start - 1),
            post('late', 'c', end), post('forged', 'd', end + 1, { createdAt: new Date(start).toISOString() }),
            post('other', 'e', start, { movieId: 'other', movieTitle: 'Ramayana' }),
            post('tv', 'f', start, { mediaType: 'tv' }), post('repost', 'g', start, { isRepost: true })];
        const result = rank('abcdefg'.split('').map(id => member(id)), reviews);
        expect(result.entries).toHaveLength(1);
        expect(result.entries[0]).toMatchObject({ userId: 'a', reviews: 2, points: 10 });
        expect(result.approvedParticipants).toBe(1);
        const format = new Intl.DateTimeFormat('en-GB', { timeZone: 'Etc/GMT+5', dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' });
        expect(format.format(start)).toBe('04/11/2026, 00:00'); expect(format.format(end)).toBe('01/12/2026, 00:00');
        expect(rank([], [], { now: end - 1 }).state).toBe('live'); expect(rank([], [], { now: end }).state).toBe('closed');
    });
    it('keeps pending reviewers in the owner queue and out of the public trophy list', () => {
        const review = post('r', 'a');
        const result = rank([member('a')], [review], { approvals: [], memberId: 'a' });
        expect(result).toMatchObject({ participants: 0, approvedParticipants: 0, member: { points: 0, pendingReviews: 1 } });
        expect(result.entries).toEqual([]);
        expect(buildApprovalQueue([member('a')], [review], [], { now: end + 1000 })).toMatchObject({ total: 1, pending: 1 });
    });
    it('gives one entry and ten participation points regardless of the number of approved reviews', () => {
        const result = rank([member('a'), member('b')], [post('r1', 'a'), post('r2', 'a'), post('r3', 'a'), post('r4', 'b')]);
        expect(result.entries.map(entry => entry.points)).toEqual([10, 10]);
        expect(result.approvedParticipants).toBe(2);
        expect(result.entries.every(entry => entry.rank === 0)).toBe(true);
    });
    it.each([
        { approvedBy: '5kvpp31VZISnXojZQRFwzbcZvtp2' }, { contestId: 'launch-2026' }, { userId: 'wrong' },
        { followedAccount: false }, { taggedAccount: false }, { sharedCardWithLink: false },
        { socialPostUrl: 'javascript:alert(1)' }, { contentHash: 'wrong' }, { approvedAt: new Date(start - 1).toISOString() },
    ])('does not verify an entry with invalid proof %j', extra => {
        const review = post('r', 'a');
        expect(rank([member('a')], [review], { approvals: [approval(review, extra)] }).approvedParticipants).toBe(0);
    });
    it('does not use a user-editable approval flag or duplicated source rows', () => {
        const review = post('r', 'a', start, { leaderboardApproval: true, points: 1000 });
        expect(rank([member('a')], [review, review], { approvals: [], memberId: 'a' }).member).toMatchObject({ points: 0, pendingReviews: 1 });
        expect(rank([member('a')], [review, review]).entries[0]).toMatchObject({ points: 10, reviews: 1 });
    });
    it('invalidates edited, deleted, revoked and suspended entries; likes do not invalidate proof', () => {
        const review = post('r', 'a'), approvals = [approval(review)];
        expect(rank([member('a')], [], { approvals }).entries).toEqual([]);
        expect(rank([member('a')], [review], { approvals: [] }).approvedParticipants).toBe(0);
        expect(rank([member('a')], [{ ...review, data: { ...review.data, text: 'Edited' } }], { approvals }).approvedParticipants).toBe(0);
        expect(rank([member('a')], [{ ...review, data: { ...review.data, ratingMode: 'stars' } }], { approvals }).approvedParticipants).toBe(0);
        expect(rank([member('a')], [{ ...review, data: { ...review.data, likes: 100 } }], { approvals }).approvedParticipants).toBe(1);
        expect(rank([member('a', { isSuspended: true })], [review], { approvals }).entries).toEqual([]);
    });
    it('returns all 155 unique people, including entries beyond page one, without review text or private profile fields', () => {
        const users = Array.from({ length: 155 }, (_, i) => member(`u${i}`, { email: 'private@example.test' }));
        const result = rank(users, users.map((user, i) => post(`r${i}`, user.id)));
        expect(result.entries).toHaveLength(155); expect(result.approvedParticipants).toBe(155);
        expect(JSON.stringify(result)).not.toMatch(/private@example|A review|socialPostUrl|contentHash/);
    });
    it('shows no entrants before launch and paginates the complete approval queue', () => {
        expect(rank([member('a')], [post('r', 'a')], { now: start - 1 })).toMatchObject({ state: 'upcoming', entries: [] });
        const reviews = Array.from({ length: 55 }, (_, i) => post(`r${i}`, 'a', start + i));
        const result = buildApprovalQueue([member('a')], reviews, [], { now: end + 1000, offset: 50 });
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
