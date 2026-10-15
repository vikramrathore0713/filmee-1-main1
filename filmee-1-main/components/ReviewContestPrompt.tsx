import { useEffect, useState } from 'react';
import { Share2, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import type { Review } from '../types';
import { useAuth } from './AuthProvider';
import { ReviewShareSheet } from './ReviewShareSheet';
import { LEADERBOARD_CONTEST, isRaffleMovie } from '../utils/leaderboardContest';

/** A non-blocking handoff after any review composer has finished closing. */
export function ReviewContestPrompt() {
    const { user } = useAuth();
    const location = useLocation();
    const [pending, setPending] = useState<Review | null>(null);
    const [review, setReview] = useState<Review | null>(null);
    const [sharing, setSharing] = useState(false);
    const [dismissed, setDismissed] = useState(false);
    useEffect(() => {
        const onPosted = (event: Event) => {
            const posted = (event as CustomEvent<Review>).detail;
            if (posted?.userId === user?.id) setPending(posted);
        };
        window.addEventListener('filmee:review-posted', onPosted);
        return () => window.removeEventListener('filmee:review-posted', onPosted);
    }, [user?.id]);
    useEffect(() => { setPending(null); setReview(null); setSharing(false); setDismissed(false); }, [user?.id]);
    useEffect(() => {
        if (!pending) return;
        const reveal = () => {
            if (document.querySelector('[role="dialog"]') || window.location.pathname === '/review' || window.location.pathname === '/compose') return;
            setDismissed(false); setReview(pending); setPending(null);
        };
        const timer = window.setInterval(reveal, 150);
        return () => window.clearInterval(timer);
    }, [pending, location.pathname]);
    const now = Date.now();
    const beforeLaunch = now < Date.parse(LEADERBOARD_CONTEST.startsAt);
    const raffleReview = review && isRaffleMovie(review);
    const closed = now >= Date.parse(LEADERBOARD_CONTEST.endsAt);
    return <>
        {review && !sharing && !dismissed && <aside aria-label="Share your published review" className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] left-1/2 z-40 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-2xl border border-[#b99bdf]/30 bg-[color:var(--cinema-card,#19141f)] p-4 text-[color:var(--cinema-ink,#eee5f8)] shadow-xl">
            <button className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full text-[color:var(--cinema-secondary,#a99bb6)]" aria-label="Dismiss sharing reminder" onClick={() => setReview(null)}><X size={16} /></button>
            <h2 className="pr-9 text-sm font-bold">Your review is live. Share your take.</h2>
            <p className="mt-2 pr-4 text-xs leading-5 text-[color:var(--cinema-secondary,#b7a9c6)]">{!raffleReview || closed ? 'Share your review with your film circle.' : beforeLaunch ? 'The ₹800 BookMyShow voucher raffle opens November 4. Ramayana reviews published November 4–30 EST qualify.' : 'Your Ramayana review is in @teamfilmee’s queue. Follow @filmeeweb on X, share your review card with its link and tag @filmeeweb, then send the X post link to @teamfilmee on Filmee for verification.'}</p>
            <button className="mt-3 flex min-h-11 items-center gap-2 rounded-xl bg-[#b298d5]/20 px-4 text-xs font-bold" onClick={() => setSharing(true)}><Share2 size={15} />Share review</button>
        </aside>}
        {review && <ReviewShareSheet isOpen={sharing} onClose={() => { setSharing(false); setDismissed(true); }} onAfterClose={() => setReview(null)} review={review} isSpoilerRevealed />}
    </>;
}
