import { mockDb } from '../mockDb';
import type { Review } from '../types';
import { draftStore } from '../utils/draftStore';

export type ReviewSave = {
    review: Review;
    isEdit: boolean;
    status: 'saving' | 'failed' | 'unconfirmed';
};
const RECOVERY_SCOPE = 'review-save-recovery';
let jobs: ReviewSave[] = [];
const listeners = new Set<() => void>();
const restoredUsers = new Set<string>();
export const subscribeReviewSaves = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
export const getReviewSaves = () => jobs;
const publish = () => { listeners.forEach(listener => listener()); };

// Recovery is account-scoped and contains the submitted content even if a tab
// closes before Firebase acknowledges it. Never automatically repost on reload:
// the original write may have succeeded while the acknowledgement was lost.
const persist = (userId: string) => {
    draftStore.write(RECOVERY_SCOPE, jobs.filter(job => job.review.userId === userId), userId);
};
export function restoreReviewSaves(userId: string) {
    if (restoredUsers.has(userId)) return;
    restoredUsers.add(userId);
    const stored = draftStore.read<ReviewSave[]>(RECOVERY_SCOPE, userId);
    if (Array.isArray(stored)) {
        const recovered = stored.filter(job => job?.review?.userId === userId && typeof job.review.id === 'string'
            && typeof job.review.text === 'string' && !jobs.some(active => active.review.id === job.review.id));
        jobs = [...jobs, ...recovered.map(job => ({ ...job, status: 'unconfirmed' as const }))];
        publish();
    }
}
export function dismissReviewSave(job: ReviewSave) {
    if (job.status === 'saving') return;
    jobs = jobs.filter(candidate => candidate !== job);
    persist(job.review.userId);
    publish();
}

/** Resolves at local enqueue; completion/failure remains tracked after unmount. */
export function queueReviewSave(
    start: (onQueued: (review: Review) => void) => Promise<Review>,
    context: { movieId: string; mediaType: 'movie' | 'tv'; isEdit: boolean; onCommitted?: () => void },
): Promise<Review> {
    const userId = mockDb.currentUser?.id;
    if (jobs.some(job => job.status === 'saving' && job.review.userId === userId
        && job.review.movieId === context.movieId && (job.review.mediaType || 'movie') === context.mediaType)) {
        return Promise.reject(new Error('Your previous review is still saving.'));
    }
    return new Promise((resolve, reject) => {
        let queued: ReviewSave | undefined;
        const onQueued = (submitted: Review) => {
            // Legacy reviews can lack a userId; recovery belongs to the session
            // that submitted the write, without changing the stored author.
            const review = { ...submitted, userId: userId || submitted.userId };
            queued = { review, isEdit: context.isEdit, status: 'saving' };
            jobs = [...jobs.filter(job => !(job.review.userId === review.userId && job.review.movieId === review.movieId
                && (job.review.mediaType || 'movie') === (review.mediaType || 'movie') && job.status !== 'saving')), queued];
            persist(review.userId);
            publish();
            resolve(review);
        };
        let committed: Promise<Review>;
        try { committed = start(onQueued); } catch (error) { reject(error); return; }
        void committed.then(review => {
            if (queued) {
                jobs = jobs.filter(job => job !== queued);
                persist(queued.review.userId);
                publish();
            }
            // Late acknowledgements for a signed-out account cannot refresh the
            // next account's screen or trigger its success feedback.
            if (mockDb.currentUser?.id === userId) {
                void Promise.resolve().then(() => context.onCommitted?.()).catch(error => console.error('Review refresh failed', error));
                window.dispatchEvent(new CustomEvent('filmee:app-toast', { detail: { message: 'Review saved', tone: 'success' } }));
            }
            resolve(review); // Also supports callers that do not expose a local enqueue callback.
        }, error => {
            if (!queued) { reject(error); return; }
            jobs = jobs.map(job => job === queued ? { ...job, status: 'failed' } : job);
            persist(queued.review.userId);
            publish();
            console.error('Review could not sync; submitted draft retained', error);
        });
    });
}
