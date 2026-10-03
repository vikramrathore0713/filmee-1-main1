import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../components/AuthProvider';
import { fetchLeaderboardApprovalQueue, setLeaderboardReviewApproval } from '../services/leaderboardApprovalService';
import type { LeaderboardApprovalQueue, LeaderboardReview } from '../types/leaderboard';
import { LEADERBOARD_APPROVER_ID, normalizeTwitterPostUrl } from '../utils/leaderboardContest';
import '../src/styles/leaderboard.css';

function ApprovalReview({ review, onChanged }: { review: LeaderboardReview; onChanged: (approved: boolean, link: string | null) => void }) {
    const [url, setUrl] = useState(review.socialPostUrl || '');
    const [working, setWorking] = useState(false);
    const [error, setError] = useState('');
    const normalized = normalizeTwitterPostUrl(url);
    const [confirmed, setConfirmed] = useState(false);
    const act = async (approve: boolean) => {
        if (working || (approve && (!normalized || !confirmed))) return;
        setWorking(true); setError('');
        try {
            await setLeaderboardReviewApproval(review, approve ? normalized : null);
            onChanged(approve, approve ? normalized : null);
            setConfirmed(false);
        } catch (reason) {
            setError(reason instanceof DOMException && reason.name === 'TimeoutError'
                ? 'The save is still unconfirmed. Reconnect and refresh approvals to check its status before trying again.'
                : (reason as { code?: string }).code === 'permission-denied'
                ? 'Approval is unavailable. The contest permission rules must be published before approvals can be saved.'
                : 'The approval could not be saved. Please try again.');
        } finally { setWorking(false); }
    };
    return <article className="approval-review">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2>{review.movieTitle}</h2><p>{review.displayName} · @{review.username}</p></div>
            <span className={`approval-label ${review.approved ? 'approval-label-approved' : ''}`}>{review.approved ? 'Approved · 10 pts' : 'Pending · 0 pts'}</span></div>
        <p className="approval-date">Published {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(review.publishedAt))} IST</p>
        <Link className="approval-review-link" to={`/review/${encodeURIComponent(review.id)}`} target="_blank" rel="noopener noreferrer">Read the review <ExternalLink size={13} /></Link>
        {review.approved ? <div className="flex flex-wrap items-center justify-between gap-2">
            <a className="approval-review-link" href={review.socialPostUrl!} target="_blank" rel="noopener noreferrer">Confirmed Twitter post <ExternalLink size={13} /></a>
            <button className="approval-revoke" disabled={working} onClick={() => void act(false)}>{working ? 'Saving…' : 'Revoke points'}</button>
        </div> : <>
            <label className="approval-input-label" htmlFor={`social-${review.id}`}>Twitter post link from the member’s DM</label>
            <input id={`social-${review.id}`} type="url" value={url} onChange={event => { setUrl(event.target.value); setConfirmed(false); }} placeholder="https://x.com/username/status/…" className="approval-input" disabled={working} />
            {url && !normalized && <p className="approval-error">Enter a public Twitter/X post URL.</p>}
            {normalized && <a className="approval-review-link" href={normalized} target="_blank" rel="noopener noreferrer">Open Twitter post <ExternalLink size={13} /></a>}
            <label className="approval-confirm"><input type="checkbox" checked={confirmed} disabled={working} onChange={event => setConfirmed(event.target.checked)} /><span>I checked that this post shares this review and belongs to this member.</span></label>
            <button className="approval-approve" onClick={() => void act(true)} disabled={working || !normalized || !confirmed}><Check size={15} />{working ? 'Saving…' : 'Approve 10 points'}</button>
        </>}
        {error && <p role="alert" className="approval-error">{error}</p>}
    </article>;
}

export default function LeaderboardApproval() {
    const { user } = useAuth();
    const allowed = user?.id === LEADERBOARD_APPROVER_ID;
    const [queue, setQueue] = useState<LeaderboardApprovalQueue>();
    const [offset, setOffset] = useState(0);
    const [retry, setRetry] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);
    useEffect(() => {
        if (!allowed) return;
        const controller = new AbortController();
        setLoading(true); setError(false); setQueue(undefined);
        void fetchLeaderboardApprovalQueue(offset, controller.signal).then(next => {
            if (!controller.signal.aborted) setQueue(next);
        }).catch(() => { if (!controller.signal.aborted) setError(true); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [allowed, offset, retry]);
    if (!allowed) return <div className="leaderboard-page app-content-inset"><div className="leaderboard-content py-16"><h1 className="text-xl font-bold">Approval is only available to the contest owner.</h1><Link className="leaderboard-create" to="/leaderboard">View leaderboard</Link></div></div>;
    return <div className="leaderboard-page app-content-inset">
        <header className="leaderboard-header"><Link to="/profile" className="leaderboard-icon-button" aria-label="Back to profile"><ArrowLeft size={20} /></Link><span className="leaderboard-header-title"><ShieldCheck size={17} /> Approval</span><button className="leaderboard-icon-button" aria-label="Refresh approvals" onClick={() => setRetry(value => value + 1)} disabled={loading}><RefreshCw size={18} className={loading ? 'animate-spin motion-reduce:animate-none' : ''} /></button></header>
        <main className="leaderboard-content pt-6"><span className="leaderboard-eyebrow">Contest owner · @iamharryghai</span><h1 className="mt-3 text-3xl font-bold tracking-tight">Review approvals</h1>
            <p className="mt-3 text-xs leading-6 text-[color:var(--cinema-meta,#a99db5)]">Check the Twitter post link sent to @iamharryghai. Confirm the review and the member, then approve 10 points.</p>
            {queue && <p role="status" className="mt-5 text-xs text-[color:var(--cinema-gold,#ceb98e)]">{queue.pending} pending · {queue.total} qualifying {queue.total === 1 ? 'review' : 'reviews'}</p>}
            {loading && <p role="status" className="py-12 text-sm text-[color:var(--cinema-meta,#a99db5)]">Loading approvals…</p>}
            {error && <div className="leaderboard-error mt-6" role="alert">Approvals could not be loaded.<button onClick={() => setRetry(value => value + 1)}>Retry</button></div>}
            {queue && !queue.reviews.length && <div className="approval-empty"><ShieldCheck size={28} /><h2>No reviews to approve yet</h2><p>Only reviews published from October 31 through December 10, 2026 appear here.</p></div>}
            <div className="mt-6 space-y-4">{queue?.reviews.map(review => <ApprovalReview key={review.id} review={review} onChanged={(approved, socialPostUrl) => setQueue(previous => previous && ({
                ...previous, pending: previous.pending + (approved ? -1 : 1), reviews: previous.reviews.map(item => item.id === review.id ? { ...item, approved, socialPostUrl } : item),
            }))} />)}</div>
            {queue && queue.total > 50 && <div className="flex items-center justify-between gap-4 py-6 text-xs"><button className="min-h-11" disabled={offset === 0 || loading} onClick={() => setOffset(value => Math.max(0, value - 50))}>Previous</button><span>{offset + 1}–{Math.min(offset + 50, queue.total)} of {queue.total}</span><button className="min-h-11" disabled={offset + 50 >= queue.total || loading} onClick={() => setOffset(value => value + 50)}>Next</button></div>}
        </main>
    </div>;
}
