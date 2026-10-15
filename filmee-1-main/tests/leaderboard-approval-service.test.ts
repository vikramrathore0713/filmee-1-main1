import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const fake = vi.hoisted(() => ({ auth: { currentUser: { uid: '' }, authStateReady: vi.fn().mockResolvedValue(undefined) }, write: vi.fn().mockResolvedValue(undefined), remove: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../src/firebase', () => ({ auth: fake.auth, db: {} }));
vi.mock('firebase/firestore', () => ({ doc: (_db: unknown, collection: string, id: string) => `${collection}/${id}`, setDoc: fake.write, deleteDoc: fake.remove, serverTimestamp: () => 'server-time' }));
import { setLeaderboardReviewApproval } from '../services/leaderboardApprovalService';
import { LEADERBOARD_APPROVER_ID } from '../utils/leaderboardContest';
const review = { id: 'review-one', userId: 'member', displayName: 'Member', username: 'member', movieTitle: 'King', publishedAt: '2026-11-01T00:00:00Z', contentHash: 'a'.repeat(64), approved: false, socialPostUrl: null };
describe('review approval service', () => {
    beforeEach(() => { fake.write.mockClear(); fake.remove.mockClear(); fake.auth.currentUser.uid = LEADERBOARD_APPROVER_ID; });
    afterEach(() => vi.useRealTimers());
    it('bounds a stalled save so the owner is not stuck waiting indefinitely', async () => {
        vi.useFakeTimers();
        fake.write.mockImplementationOnce(() => new Promise(() => {}));
        const saving = setLeaderboardReviewApproval(review, 'https://x.com/member/status/12345');
        const assertion = expect(saving).rejects.toMatchObject({ name: 'TimeoutError' });
        await vi.advanceTimersByTimeAsync(15_000);
        await assertion;
    });
    it('waits for the real Firebase account and refuses an impersonated client profile', async () => {
        fake.auth.currentUser.uid = 'impostor';
        await expect(setLeaderboardReviewApproval(review, 'https://x.com/member/status/12345')).rejects.toThrow('Only the contest owner');
        expect(fake.auth.authStateReady).toHaveBeenCalled(); expect(fake.write).not.toHaveBeenCalled();
    });
    it('writes a single trusted approval with normalized post link and server timestamp', async () => {
        await setLeaderboardReviewApproval(review, 'https://twitter.com/member/status/12345?s=20');
        expect(fake.write).toHaveBeenCalledWith('leaderboard_approvals/review-one', {
            reviewId: 'review-one', userId: 'member', contestId: 'ramayana-raffle-2026', approvedBy: LEADERBOARD_APPROVER_ID,
            approvedAt: 'server-time', socialPostUrl: 'https://x.com/member/status/12345', contentHash: review.contentHash, followedAccount: true, sharedCardWithLink: true, taggedAccount: true,
        });
    });
    it('rejects invalid links and revokes the approval document without touching the review', async () => {
        await expect(setLeaderboardReviewApproval(review, 'https://evil.com/post')).rejects.toThrow('valid Twitter');
        expect(fake.write).not.toHaveBeenCalled();
        await setLeaderboardReviewApproval(review, null); expect(fake.remove).toHaveBeenCalledWith('leaderboard_approvals/review-one');
    });
});
