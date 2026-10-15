import { isRaffleDemo, demoSavedDraw, demoDraw } from './raffleDemo';
import { doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../src/firebase';
import type { LeaderboardEntry, RaffleDraw } from '../types/leaderboard';
import { LEADERBOARD_APPROVER_ID, LEADERBOARD_CONTEST } from '../utils/leaderboardContest';
import { withDeadline } from '../utils/asyncRequest';
import { randomRaffleIndex } from '../utils/raffleDraw';
import { fetchLeaderboard } from './leaderboardService';

const reference = () => doc(db, 'raffle_draws', LEADERBOARD_CONTEST.id);
function readDraw(data: any): RaffleDraw {
    return { ...data, drawnAt: data.drawnAt?.toDate?.().toISOString() || data.drawnAt };
}
export async function fetchRaffleDraw(): Promise<RaffleDraw | null> {
    if (isRaffleDemo()) return demoSavedDraw();
    const saved = await withDeadline(getDoc(reference()), { timeoutMs: 15_000 });
    return saved.exists() ? readDraw(saved.data()) : null;
}

export async function drawRaffle(): Promise<{ draw: RaffleDraw; pool: LeaderboardEntry[] }> {
    if (isRaffleDemo()) return demoDraw();
    await withDeadline(auth.authStateReady(), { timeoutMs: 15_000 });
    if (auth.currentUser?.uid !== LEADERBOARD_APPROVER_ID) throw new Error('Only @teamfilmee can draw the winner.');
    if (Date.now() < Date.parse(LEADERBOARD_CONTEST.drawsAt)) throw new Error('The draw opens December 1, 2026, EST.');
    // Refresh every participant, including those beyond the first displayed page.
    const data = await fetchLeaderboard();
    if (data.state !== 'closed') throw new Error('The entry period has not closed on the server.');
    const pool = data.entries.filter(member => member.reviews > 0 && member.reviewId).sort((a, b) => a.userId.localeCompare(b.userId, 'en'));
    if (!pool.length) throw new Error('There are no verified entries to draw.');
    const bytes = new TextEncoder().encode(JSON.stringify(pool.map(member => [member.userId, member.reviewId])));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const poolHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    const winner = pool[randomRaffleIndex(pool.length)];
    const draw: RaffleDraw = {
        contestId: LEADERBOARD_CONTEST.id, winnerId: winner.userId, winnerName: winner.displayName,
        winnerUsername: winner.username, reviewId: winner.reviewId!, poolSize: pool.length, poolHash,
        drawnBy: LEADERBOARD_APPROVER_ID, drawnAt: new Date().toISOString(),
    };
    const saved = await withDeadline(runTransaction(db, async transaction => {
        const existing = await transaction.get(reference());
        if (existing.exists()) return readDraw(existing.data());
        transaction.set(reference(), { ...draw, drawnAt: serverTimestamp() });
        return draw;
    }), { timeoutMs: 20_000 });
    return { draw: saved, pool };
}
