import type { Movie } from '../types';
import { readSessionStorage, writeSessionStorage, removeSessionStorage } from './browserStorage';

const KEY = 'filmee:interest-intent:v1';
export const INTEREST_RETURN = '/bms-tracker?interest=filmee';
interface InterestIntent { movie: Movie; createdAt: number; owner: string | null }
let memory: InterestIntent | null = null;
function read(): InterestIntent | null {
    try {
        const value = memory || JSON.parse(readSessionStorage(KEY) || 'null');
        if (!value || !/^[1-9]\d*$/.test(value.movie?.id) || typeof value.movie.title !== 'string'
            || !Number.isFinite(value.createdAt) || Date.now() - value.createdAt > 3600000) return null;
        return value;
    } catch { return null; }
}
export function beginInterestIntent(movie: Movie) {
    memory = { movie, createdAt: Date.now(), owner: null };
    writeSessionStorage(KEY, JSON.stringify(memory));
}
export function cancelInterestIntent() { memory = null; removeSessionStorage(KEY); }
export function interestAuthDestination() { return read() ? INTEREST_RETURN : null; }
export function confirmInterestAuthentication(uid?: string) {
    const value = read();
    if (!value || !uid) return;
    memory = { ...value, owner: uid };
    writeSessionStorage(KEY, JSON.stringify(memory));
}
/** Consume before sending: rerenders, StrictMode and refresh cannot submit twice.
 * The backend operation is also an idempotent set, never a toggle. */
export function takeInterestIntent(uid: string): Movie | null {
    const value = read();
    cancelInterestIntent();
    return value?.owner === uid ? value.movie : null;
}
