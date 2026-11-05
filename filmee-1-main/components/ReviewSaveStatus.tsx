import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from './AuthProvider';
import { mockDb } from '../mockDb';
import { dismissReviewSave, getReviewSaves, restoreReviewSaves, subscribeReviewSaves } from '../services/reviewSaveQueue';
import { draftStore } from '../utils/draftStore';

export function ReviewSaveStatus() {
    const { user } = useAuth();
    const jobs = useSyncExternalStore(subscribeReviewSaves, getReviewSaves);
    const [opening, setOpening] = useState(false);
    const [openError, setOpenError] = useState('');
    const navigate = useNavigate();
    const location = useLocation();
    useEffect(() => { if (user) restoreReviewSaves(user.id); }, [user?.id]);
    const mine = jobs.filter(job => job.review.userId === user?.id);
    const pending = mine.some(job => job.status === 'saving');
    useEffect(() => {
        if (!pending) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [pending]);
    const job = mine.find(item => item.status !== 'saving') || mine[0];
    if (!job) return null;
    const recover = async () => {
        const hasOpenEditor = location.pathname === '/review' || Array.from(document.querySelectorAll(
            '[data-review-composer-mode], [role="dialog"][aria-modal="true"]',
        )).some(element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden');
        if (hasOpenEditor) {
            setOpenError('Close your current editor before reopening this draft.');
            return;
        }
        setOpening(true);
        setOpenError('');
        const ownerId = user?.id;
        try {
            // Resolve acknowledgement uncertainty before choosing edit vs create.
            const saved = await mockDb.getReview(job.review.id);
            if (mockDb.currentUser?.id !== ownerId) return;
            const review = job.review;
            const movie = { id: review.movieId, title: review.movieTitle, poster: review.moviePoster,
                backdrop: review.movieBackdrop, year: review.movieYear, media_type: review.mediaType || 'movie' };
            draftStore.write(saved ? `review-edit:${saved.id}` : `review:${movie.media_type}:${movie.id}`, {
                text: review.text, rating: review.rating, ratingMode: review.ratingMode, isSpoiler: Boolean(review.isSpoiler),
            });
            dismissReviewSave(job);
            navigate('/review', { state: { movie, ...(saved ? { reviewToEdit: { ...saved,
                text: review.text, rating: review.rating, ratingMode: review.ratingMode, isSpoiler: review.isSpoiler } } : {}) } });
        } catch { setOpenError('Could not check the saved review. Please reconnect and try again.'); } finally { setOpening(false); }
    };
    return <aside role="status" aria-live="polite" className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[210] mx-auto flex max-w-lg items-center gap-3 rounded-2xl border border-border bg-card p-4 text-sm text-foreground shadow-xl">
        {job.status === 'saving' ? <><Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /><span>Saving your review… You can keep browsing.</span></> : <>
            <span className="flex-1">{openError || (job.status === 'unconfirmed' ? 'Review save unconfirmed. Your draft is safe.' : 'Review wasn’t saved. Your draft is safe.')}</span>
            <button type="button" disabled={opening} onClick={() => void recover()} className="shrink-0 font-semibold text-primary">{opening ? 'Opening…' : 'Reopen draft'}</button>
        </>}
    </aside>;
}
