import { isRaffleDemo, demoApprovalQueue, demoApprove } from './raffleDemo';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../src/firebase';
import type { LeaderboardApprovalQueue, LeaderboardReview } from '../types/leaderboard';
import { fetchResource, withDeadline } from '../utils/asyncRequest';
import { LEADERBOARD_APPROVER_ID, LEADERBOARD_CONTEST, normalizeTwitterPostUrl } from '../utils/leaderboardContest';

export const fetchLeaderboardApprovalQueue = (offset = 0, signal?: AbortSignal) => (
    isRaffleDemo() ? Promise.resolve(demoApprovalQueue(offset)) : fetchResource<LeaderboardApprovalQueue>(`/api/leaderboard?queue=reviews&offset=${offset}`, async response => {
        const data = await response.json();
        if (!Array.isArray(data.reviews) || !Number.isFinite(data.total) || !Number.isFinite(data.pending)) throw new Error('Invalid approval queue');
        return data;
    }, { signal, timeoutMs: 15_000, cache: 'no-store' })
);

export async function setLeaderboardReviewApproval(review: LeaderboardReview, socialPostUrl: string | null) {
    if (isRaffleDemo()) return demoApprove(review.id, socialPostUrl !== null);
    await withDeadline(auth.authStateReady(), { timeoutMs: 15_000 });
    if (auth.currentUser?.uid !== LEADERBOARD_APPROVER_ID) throw new Error('Only the contest owner @teamfilmee can approve entries.');
    const reference = doc(db, 'leaderboard_approvals', review.id);
    if (socialPostUrl === null) return withDeadline(deleteDoc(reference), { timeoutMs: 15_000 });
    const normalized = normalizeTwitterPostUrl(socialPostUrl);
    if (!normalized) throw new Error('Enter a valid Twitter/X post link.');
    return withDeadline(setDoc(reference, {
        reviewId: review.id, userId: review.userId, contestId: LEADERBOARD_CONTEST.id,
        approvedBy: auth.currentUser.uid, approvedAt: serverTimestamp(), socialPostUrl: normalized,
        contentHash: review.contentHash, followedAccount: true, sharedCardWithLink: true, taggedAccount: true,
    }), { timeoutMs: 15_000 });
}
