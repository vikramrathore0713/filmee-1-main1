import { afterEach, describe, expect, it, vi } from 'vitest';
const fake = vi.hoisted(() => ({ write: vi.fn(), transaction: vi.fn(), auth: vi.fn() }));
vi.mock('../src/firebase', () => ({ auth: { authStateReady: fake.auth, currentUser: null }, db: {} }));
vi.mock('firebase/firestore', () => ({ doc: vi.fn(), setDoc: fake.write, deleteDoc: fake.write, getDoc: vi.fn(), runTransaction: fake.transaction, serverTimestamp: vi.fn() }));
import { fetchLeaderboard } from '../services/leaderboardService';
import { fetchLeaderboardApprovalQueue, setLeaderboardReviewApproval } from '../services/leaderboardApprovalService';
import { drawRaffle, fetchRaffleDraw } from '../services/raffleDrawService';

afterEach(() => { window.history.replaceState(null, '', '/'); vi.clearAllMocks(); });
describe('isolated 20-person preview flow', () => {
    it('starts with 20 pending names, shows only approved names, and never writes Firebase', async () => {
        window.history.replaceState(null, '', '/leaderboard/approval?raffleDemo=1');
        const queue = await fetchLeaderboardApprovalQueue();
        expect(queue.pending).toBe(20); expect(queue.reviews).toHaveLength(20);
        expect((await fetchLeaderboard()).entries).toHaveLength(0);
        await expect(drawRaffle()).rejects.toThrow('all 20');
        await setLeaderboardReviewApproval(queue.reviews[0], queue.reviews[0].socialPostUrl);
        expect((await fetchLeaderboard()).entries).toHaveLength(1);
        expect((await fetchLeaderboardApprovalQueue()).pending).toBe(19);
        for (const review of queue.reviews.slice(1)) await setLeaderboardReviewApproval(review, review.socialPostUrl);
        expect((await fetchLeaderboard()).entries).toHaveLength(20);
        const { draw } = await drawRaffle();
        expect(draw.poolSize).toBe(20); expect(queue.reviews.some(review => review.userId === draw.winnerId)).toBe(true);
        expect((await drawRaffle()).draw.winnerId).toBe(draw.winnerId);
        expect((await fetchRaffleDraw())?.winnerId).toBe(draw.winnerId);
        expect(fake.auth).not.toHaveBeenCalled(); expect(fake.write).not.toHaveBeenCalled(); expect(fake.transaction).not.toHaveBeenCalled();
    });
    it('supports revocation before the test draw without adding duplicate entries', async () => {
        window.history.replaceState(null, '', '/leaderboard/approval?raffleDemo=1');
        const [review] = (await fetchLeaderboardApprovalQueue()).reviews;
        await setLeaderboardReviewApproval(review, review.socialPostUrl); await setLeaderboardReviewApproval(review, review.socialPostUrl);
        expect((await fetchLeaderboard()).entries).toHaveLength(1);
        await setLeaderboardReviewApproval(review, null);
        expect((await fetchLeaderboard()).entries).toHaveLength(0);
        expect((await fetchLeaderboardApprovalQueue()).pending).toBe(20);
    });
});
