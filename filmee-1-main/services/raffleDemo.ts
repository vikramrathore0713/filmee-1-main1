import type { LeaderboardApprovalQueue, LeaderboardData, RaffleDraw } from '../types/leaderboard';
import { LEADERBOARD_APPROVER_ID, LEADERBOARD_CONTEST } from '../utils/leaderboardContest';
import { randomRaffleIndex } from '../utils/raffleDraw';

declare const __FILMEE_RAFFLE_PREVIEW__: boolean;
export const rafflePreviewAvailable = import.meta.env.DEV || (typeof __FILMEE_RAFFLE_PREVIEW__ !== 'undefined' && __FILMEE_RAFFLE_PREVIEW__);
const key = 'filmee:ramayana-raffle-preview:v1';
const sampleIds = Array.from({ length: 20 }, (_, i) => `preview_filmfan_${String(i + 1).padStart(2, '0')}`);
interface DemoState { active: boolean; approved: string[]; draw: RaffleDraw | null }
const initial = (): DemoState => ({ active: true, approved: [], draw: null });
function read(): DemoState {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : initial();
}
function write(value: DemoState) { localStorage.setItem(key, JSON.stringify(value)); }
export function isRaffleDemo() {
    if (!rafflePreviewAvailable || typeof window === 'undefined') return false;
    const requested = new URLSearchParams(window.location.search).get('raffleDemo');
    if (requested === '0') { const state = read(); write({ ...state, active: false }); return false; }
    if (requested === '1') { const state = read(); if (!state.active || !localStorage.getItem(key)) write({ ...state, active: true }); return true; }
    return localStorage.getItem(key) ? read().active : false;
}
export function resetRaffleDemo() { write(initial()); window.location.assign('/leaderboard/approval?raffleDemo=1'); }
export function demoLeaderboard(): LeaderboardData {
    const state = read();
    const entries = sampleIds.filter(id => state.approved.includes(id)).map(id => ({
        rank: 0, userId: id, username: id, displayName: `Preview Film Fan ${id.slice(-2)}`,
        reviews: 1, pendingReviews: 0, points: 10, reviewId: `review-${id}`,
    }));
    return { contestId: LEADERBOARD_CONTEST.id, startsAt: LEADERBOARD_CONTEST.startsAt, endsAt: LEADERBOARD_CONTEST.endsAt,
        state: 'live', updatedAt: new Date().toISOString(), participants: entries.length, approvedParticipants: entries.length,
        entries, member: null };
}
export function demoApprovalQueue(offset = 0): LeaderboardApprovalQueue {
    const state = read();
    return { total: 20, pending: 20 - state.approved.length, updatedAt: new Date().toISOString(), reviews: sampleIds.slice(offset, offset + 50).map(id => ({
        id: `review-${id}`, userId: id, username: id, displayName: `Preview Film Fan ${id.slice(-2)}`, movieTitle: 'Ramayana',
        publishedAt: '2026-11-04T17:00:00.000Z', contentHash: 'd'.repeat(64), approved: state.approved.includes(id),
        socialPostUrl: `https://x.com/preview_fan${id.slice(-2)}/status/10000${id.slice(-2)}`,
    })) };
}
export function demoApprove(reviewId: string, approved: boolean) {
    const state = read(), id = reviewId.replace(/^review-/, '');
    if (!sampleIds.includes(id) || state.draw) throw new Error('The test entry is unavailable or the draw is final.');
    write({ ...state, approved: approved ? [...new Set([...state.approved, id])] : state.approved.filter(value => value !== id) });
}
export function demoSavedDraw() { return read().draw; }
export function demoDraw() {
    const state = read(), pool = demoLeaderboard().entries;
    if (state.draw) return { draw: state.draw, pool };
    if (pool.length !== 20) throw new Error('Approve all 20 test participants before drawing.');
    const winner = pool[randomRaffleIndex(pool.length)];
    const draw: RaffleDraw = { contestId: LEADERBOARD_CONTEST.id, winnerId: winner.userId, winnerName: winner.displayName,
        winnerUsername: winner.username, reviewId: winner.reviewId!, poolSize: pool.length, poolHash: 'preview-test',
        drawnBy: LEADERBOARD_APPROVER_ID, drawnAt: new Date().toISOString() };
    write({ ...state, draw });
    return { draw, pool };
}
