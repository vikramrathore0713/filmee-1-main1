import { isRaffleDemo } from '../services/raffleDemo';
import { RafflePreviewBanner } from '../components/RafflePreviewBanner';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../components/AuthProvider';
import { fetchLeaderboardApprovalQueue, setLeaderboardReviewApproval } from '../services/leaderboardApprovalService';
import type { LeaderboardApprovalQueue, LeaderboardReview } from '../types/leaderboard';
import { LEADERBOARD_APPROVER_ID, normalizeTwitterPostUrl } from '../utils/leaderboardContest';
import '../src/styles/leaderboard.css';
import { RaffleWheel } from '../components/RaffleWheel';

function ApprovalReview({ review, onChanged, finalized }: { finalized: boolean; review: LeaderboardReview; onChanged: (approved: boolean, link: string | null) => void }) {
    const [url, setUrl] = useState(review.socialPostUrl || '');
    const [working, setWorking] = useState(false);
    const [error, setError] = useState('');
    const normalized = normalizeTwitterPostUrl(url);
    const demo = isRaffleDemo();
    const [confirmed, setConfirmed] = useState(demo);
    const [followed, setFollowed] = useState(demo);
    const [tagged, setTagged] = useState(demo);
    const act = async (approve: boolean) => {
        if (finalized || working || (approve && (!normalized || !confirmed || !followed || !tagged))) return;
        setWorking(true); setError('');
        try {
            await setLeaderboardReviewApproval(review, approve ? normalized : null);
            onChanged(approve, approve ? normalized : null);
            setConfirmed(false); setFollowed(false); setTagged(false);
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
            <span className={`approval-label ${review.approved ? 'approval-label-approved' : ''}`}>{review.approved ? 'Verified · 1 entry' : 'Awaiting verification'}</span></div>
        <p className="approval-date">Published {new Intl.DateTimeFormat('en-IN', { timeZone: 'Etc/GMT+5', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(review.publishedAt))} EST</p>
        {demo ? <p>Dummy review · sample X follow, tag, card and link checks are prefilled for this test.</p> : <Link className="approval-review-link" to={`/review/${encodeURIComponent(review.id)}`} target="_blank" rel="noopener noreferrer">Read the review <ExternalLink size={13} /></Link>}
        {review.approved ? <div className="flex flex-wrap items-center justify-between gap-2">
            {demo ? <p>Test verification saved</p> : <a className="approval-review-link" href={review.socialPostUrl!} target="_blank" rel="noopener noreferrer">Verified X post <ExternalLink size={13} /></a>}
            <button className="approval-revoke" disabled={working || finalized} onClick={() => void act(false)}>{working ? 'Saving…' : 'Revoke verification'}</button>
        </div> : <>
            {!demo && <><label className="approval-input-label" htmlFor={`social-${review.id}`}>Member’s public X post link</label>
            <input id={`social-${review.id}`} type="url" value={url} onChange={event => { setUrl(event.target.value); setConfirmed(false); setFollowed(false); setTagged(false); }} placeholder="https://x.com/username/status/…" className="approval-input" disabled={working || finalized} />
            {url && !normalized && <p className="approval-error">Enter a public Twitter/X post URL.</p>}
            {normalized && <a className="approval-review-link" href={normalized} target="_blank" rel="noopener noreferrer">Open X post <ExternalLink size={13} /></a>}
            <label className="approval-confirm"><input type="checkbox" checked={confirmed} disabled={working || finalized} onChange={event => setConfirmed(event.target.checked)} /><span>I checked this member’s X timeline post contains their Ramayana review card and its Filmee review link, published before November 30 at 11:59 PM EST.</span></label>
            <label className="approval-confirm"><input type="checkbox" checked={followed} disabled={working || finalized} onChange={event => setFollowed(event.target.checked)} /><span>I checked that this member follows @filmeeweb on X.</span></label>
            <label className="approval-confirm"><input type="checkbox" checked={tagged} disabled={working || finalized} onChange={event => setTagged(event.target.checked)} /><span>I checked that this post tags @filmeeweb.</span></label>
            </>}<button className="approval-approve" onClick={() => void act(true)} disabled={finalized || working || !normalized || !confirmed || !followed || !tagged}><Check size={15} />{working ? 'Saving…' : demo ? 'Approve test entry' : 'Verify entry · 10 points'}</button>
        </>}
        {error && <p role="alert" className="approval-error">{error}</p>}
    </article>;
}

export default function LeaderboardApproval() {
    const { user } = useAuth();
    const allowed = isRaffleDemo() || user?.id === LEADERBOARD_APPROVER_ID;
    const [queue, setQueue] = useState<LeaderboardApprovalQueue>();
    const [offset, setOffset] = useState(0);
    const [retry, setRetry] = useState(0);
    const [revision, setRevision] = useState(0);
    const [finalized, setFinalized] = useState(false);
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
        <main className="leaderboard-content pt-6"><RafflePreviewBanner /><span className="leaderboard-eyebrow">Contest owner · @teamfilmee</span><h1 className="mt-3 text-3xl font-bold tracking-tight">Ramayana approvals</h1>
            <p className="mt-3 text-xs leading-6 text-[color:var(--cinema-meta,#a99db5)]">Qualifying Ramayana reviews arrive here automatically. Check the member’s X post, review card, Filmee link, @filmeeweb tag and follow before verifying their entry. Each person gets one chance; extra reviews never add chances.</p>
            {finalized && <p role="status" className="raffle-note">The winner has been saved. Entry approvals are locked.</p>}
            {queue && <p role="status" className="mt-5 text-xs text-[color:var(--cinema-gold,#ceb98e)]">{queue.pending} pending · {queue.total} qualifying {queue.total === 1 ? 'review' : 'reviews'}</p>}
            {loading && <p role="status" className="py-12 text-sm text-[color:var(--cinema-meta,#a99db5)]">Loading approvals…</p>}
            {error && <div className="leaderboard-error mt-6" role="alert">Approvals could not be loaded.<button onClick={() => setRetry(value => value + 1)}>Retry</button></div>}
            {queue && !queue.reviews.length && <div className="approval-empty"><ShieldCheck size={28} /><h2>No reviews to approve yet</h2><p>Only original Ramayana reviews published November 4–30, 2026, EST appear here.</p></div>}
            <div className="mt-6 space-y-4">{queue?.reviews.map(review => <ApprovalReview key={review.id} review={review} finalized={finalized} onChanged={(approved, socialPostUrl) => { setRevision(value => value + 1); setQueue(previous => previous && ({
                ...previous, pending: previous.pending + (approved ? -1 : 1), reviews: previous.reviews.map(item => item.id === review.id ? { ...item, approved, socialPostUrl } : item),
            })); }} />)}</div>
            {queue && queue.total > 50 && <div className="flex items-center justify-between gap-4 py-6 text-xs"><button className="min-h-11" disabled={offset === 0 || loading} onClick={() => setOffset(value => Math.max(0, value - 50))}>Previous</button><span>{offset + 1}–{Math.min(offset + 50, queue.total)} of {queue.total}</span><button className="min-h-11" disabled={offset + 50 >= queue.total || loading} onClick={() => setOffset(value => value + 50)}>Next</button></div>}
            <RaffleWheel revision={revision + retry} onFinalized={setFinalized} />
        </main>
    </div>;
}
