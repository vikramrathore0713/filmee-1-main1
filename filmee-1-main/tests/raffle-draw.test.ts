import { describe, expect, it, vi, beforeEach } from 'vitest';
import { randomRaffleIndex } from '../utils/raffleDraw';
const fake = vi.hoisted(() => ({
    auth: { currentUser: { uid: '' }, authStateReady: vi.fn().mockResolvedValue(undefined) },
    fetch: vi.fn(), get: vi.fn(), set: vi.fn(), read: vi.fn(), transaction: vi.fn(),
}));
vi.mock('../src/firebase', () => ({ auth: fake.auth, db: {} }));
vi.mock('../services/leaderboardService', () => ({ fetchLeaderboard: fake.fetch }));
vi.mock('firebase/firestore', () => ({
    doc: (_db: unknown, collection: string, id: string) => `${collection}/${id}`, getDoc: fake.read,
    serverTimestamp: () => 'server-time', runTransaction: fake.transaction,
}));
import { drawRaffle } from '../services/raffleDrawService';
import { LEADERBOARD_APPROVER_ID, LEADERBOARD_CONTEST } from '../utils/leaderboardContest';

beforeEach(() => {
    vi.clearAllMocks(); vi.useRealTimers();
    fake.auth.currentUser.uid = LEADERBOARD_APPROVER_ID;
    fake.get.mockResolvedValue({ exists: () => false });
    fake.transaction.mockImplementation(async (_db, action) => action({ get: fake.get, set: fake.set }));
});
describe('raffle randomness', () => {
    it('rejects biased tail values before mapping to an index', () => {
        const values = [0xffffffff, 8];
        const fill = vi.fn(array => { array[0] = values.shift()!; return array; });
        expect(randomRaffleIndex(3, fill)).toBe(2); expect(fill).toHaveBeenCalledTimes(2);
    });
    it('can select the final entry in a large pool and rejects empty pools', () => {
        expect(randomRaffleIndex(10001, array => { array[0] = 10000; return array; })).toBe(10000);
        expect(() => randomRaffleIndex(0)).toThrow('Invalid');
    });
});
describe('saved single-winner draw', () => {
    it('refuses early draws and the former owner', async () => {
        vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-30T23:59:00-05:00'));
        await expect(drawRaffle()).rejects.toThrow('December 1'); expect(fake.fetch).not.toHaveBeenCalled();
        vi.setSystemTime(new Date(LEADERBOARD_CONTEST.drawsAt)); fake.auth.currentUser.uid = '5kvpp31VZISnXojZQRFwzbcZvtp2';
        await expect(drawRaffle()).rejects.toThrow('@teamfilmee'); expect(fake.transaction).not.toHaveBeenCalled(); vi.useRealTimers();
    });
    it('refreshes the entire pool, excludes pending members, and stores one winner atomically', async () => {
        vi.useFakeTimers(); vi.setSystemTime(new Date(LEADERBOARD_CONTEST.drawsAt));
        const entries = Array.from({ length: 155 }, (_, i) => ({ userId: `u${i}`, reviewId: `r${i}`, displayName: `Person ${i}`, username: `person${i}`, reviews: i === 100 ? 0 : i + 1 }));
        fake.fetch.mockResolvedValue({ state: 'closed', entries });
        const result = await drawRaffle();
        expect(result.pool).toHaveLength(154); expect(result.draw.poolSize).toBe(154);
        expect(result.pool.some(member => member.userId === 'u100')).toBe(false);
        expect(fake.set).toHaveBeenCalledWith('raffle_draws/ramayana-raffle-2026', expect.objectContaining({ drawnAt: 'server-time', poolHash: expect.stringMatching(/^[a-f0-9]{64}$/) }));
        vi.useRealTimers();
    });
    it('returns the already saved winner without writing a replacement', async () => {
        vi.useFakeTimers(); vi.setSystemTime(new Date(LEADERBOARD_CONTEST.drawsAt));
        fake.fetch.mockResolvedValue({ state: 'closed', entries: [{ userId: 'a', reviewId: 'r', reviews: 1 }] });
        fake.get.mockResolvedValue({ exists: () => true, data: () => ({ winnerId: 'original', winnerName: 'Original winner', drawnAt: '2026-12-01T05:00:00Z' }) });
        const result = await drawRaffle(); expect(result.draw.winnerId).toBe('original'); expect(fake.set).not.toHaveBeenCalled(); vi.useRealTimers();
    });
});
