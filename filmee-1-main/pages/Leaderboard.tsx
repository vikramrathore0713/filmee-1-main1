import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowUpRight, Check, Crown, Film, RefreshCw, Ticket, Trophy } from 'lucide-react';
import { useAuth } from '../components/AuthProvider';
import { fetchLeaderboard, readLeaderboardCache } from '../services/leaderboardService';
import type { LeaderboardData, LeaderboardEntry } from '../types/leaderboard';
import '../src/styles/leaderboard.css';

function MemberAvatar({ member, large = false }: { member: LeaderboardEntry; large?: boolean }) {
    const [failed, setFailed] = useState(false);
    useEffect(() => setFailed(false), [member.avatar]);
    return <span className={`leaderboard-avatar ${large ? 'leaderboard-avatar-large' : ''}`} aria-hidden="true">
        {member.avatar && !failed
            ? <img src={member.avatar} alt="" loading="lazy" onError={() => setFailed(true)} />
            : member.displayName.trim().slice(0, 1).toUpperCase() || 'F'}
    </span>;
}

function Ranking({ data, currentUserId }: { data: LeaderboardData; currentUserId?: string }) {
    return <ol className="leaderboard-ranks" aria-label="Top 10 members">
        {Array.from({ length: 10 }, (_, index) => {
            const member = data.entries[index];
            const own = member?.userId === currentUserId;
            return <li key={index} className={`leaderboard-row ${member ? '' : 'leaderboard-row-empty'} ${index === 0 && member ? 'leaderboard-row-first' : ''} ${own ? 'leaderboard-row-own' : ''}`} data-rank={index + 1}>
                <span className={`leaderboard-rank ${index < 3 ? `leaderboard-medal-${index + 1}` : ''}`}>
                    {index === 0 && member ? <Crown size={19} aria-hidden="true" /> : String(index + 1).padStart(2, '0')}
                    {index === 0 && member && <span className="sr-only">1</span>}
                </span>
                {member ? <>
                    <Link to={`/user/${encodeURIComponent(member.userId)}`} className="leaderboard-member" aria-label={`View ${member.displayName}'s profile`}>
                        <MemberAvatar member={member} />
                        <span className="min-w-0">
                            <span className="leaderboard-member-name">{member.displayName}{own && <span className="leaderboard-you">You</span>}</span>
                            <span className="leaderboard-member-handle">@{member.username}</span>
                        </span>
                    </Link>
                    <span className="leaderboard-counts">{member.reviews} approved {member.reviews === 1 ? 'review' : 'reviews'}</span>
                    <span className="leaderboard-score"><strong>{member.points.toLocaleString('en-IN')}</strong><span>pts</span></span>
                </> : <>
                    <span className="leaderboard-empty-name" aria-label={`Position ${index + 1} is open`}>-</span>
                    <span className="leaderboard-score" aria-hidden="true">-</span>
                </>}
            </li>;
        })}
    </ol>;
}

export default function Leaderboard() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const memberId = user?.id || '';
    const [data, setData] = useState<LeaderboardData | undefined>(() => readLeaderboardCache(memberId));
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(false);
    const [retry, setRetry] = useState(0);
    const refresh = useCallback(() => setRetry(value => value + 1), []);

    useEffect(() => {
        const controller = new AbortController();
        let loading = false;
        setData(readLeaderboardCache(memberId));
        const load = async () => {
            if (loading || controller.signal.aborted) return;
            loading = true;
            setRefreshing(true);
            try {
                const next = await fetchLeaderboard(memberId, controller.signal);
                if (!controller.signal.aborted) { setData(next); setError(false); }
            } catch {
                if (!controller.signal.aborted) setError(true);
            } finally {
                loading = false;
                if (!controller.signal.aborted) setRefreshing(false);
            }
        };
        void load();
        const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
        const interval = window.setInterval(onVisible, 60_000);
        window.addEventListener('online', onVisible);
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            controller.abort(); window.clearInterval(interval);
            window.removeEventListener('online', onVisible);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [memberId, retry]);

    const upcoming = !data || data.state === 'upcoming';
    const closed = data?.state === 'closed';
    const leader = data?.entries[0];

    return <div className="leaderboard-page app-content-inset">
        <header className="leaderboard-header">
            <button className="leaderboard-icon-button" type="button" aria-label="Back to Home" onClick={() => navigate('/home')}><ArrowLeft size={20} /></button>
            <span className="leaderboard-header-title"><Trophy size={16} /> Leaderboard</span>
            <button className="leaderboard-icon-button" type="button" aria-label="Refresh leaderboard" disabled={refreshing} onClick={refresh}>
                <RefreshCw size={18} className={refreshing ? 'animate-spin motion-reduce:animate-none' : ''} />
            </button>
        </header>
        <main className="leaderboard-content">
            <section className="leaderboard-hero" aria-labelledby="leaderboard-heading">
                <div className="leaderboard-hero-copy">
                    <span className="leaderboard-eyebrow">Filmee · First edition</span>
                    <h1 id="leaderboard-heading">The spotlight<br />is earned.</h1>
                    <p>Good cinema starts conversations.<br />Make yours count.</p>
                </div>
                <div className="leaderboard-trophy" aria-hidden="true"><Trophy strokeWidth={1.15} /><span>TOP 10</span></div>
            </section>

            <section className="leaderboard-prize" aria-labelledby="leaderboard-prize-heading">
                <span className="leaderboard-ticket"><Ticket strokeWidth={1.4} aria-hidden="true" /></span>
                <div>
                    <span className="leaderboard-eyebrow">A seat on us</span>
                    <h2 id="leaderboard-prize-heading">Two free movie tickets.</h2>
                    <p>Finish in first place when the contest closes on December 10, 2026 to win.</p>
                </div>
            </section>

            <div className="leaderboard-dates">
                <div><span>Starts</span><strong>31 Oct 2026</strong></div>
                <span className="leaderboard-date-line" aria-hidden="true" />
                <div><span>Closes · 11:59 p.m. IST</span><strong>10 Dec 2026</strong></div>
            </div>

            <section className="leaderboard-scoring" aria-label="How to earn points">
                <div><Film size={17} aria-hidden="true" /><span>Approved review</span><strong>+10 <small>pts</small></strong></div>
            </section>

            <div className="leaderboard-share-rule"><p>Share your review, then send the Twitter post link to <a href="https://x.com/iamharryghai" target="_blank" rel="noopener noreferrer">@iamharryghai</a> for confirmation. Review points are added after approval.</p></div>

            {data && <div className="leaderboard-status" role="status">
                <span className={`leaderboard-status-dot ${closed ? 'leaderboard-status-closed' : ''}`} />
                <span>{upcoming ? 'The race begins October 31' : closed ? 'Contest closed · Results subject to verification' : 'The race is on'}</span>
                {!upcoming && !closed && <span className="leaderboard-status-meta">Refreshes every minute</span>}
            </div>}

            {leader && <section className="leaderboard-leader" aria-label="Current leader">
                <div className="leaderboard-leader-kicker"><Crown size={15} /> {closed ? 'Top position' : 'Leading the way'}</div>
                <Link to={`/user/${encodeURIComponent(leader.userId)}`} className="leaderboard-leader-profile">
                    <MemberAvatar member={leader} large />
                    <div className="min-w-0"><h2>{leader.displayName}</h2><p>@{leader.username}</p></div>
                    <span className="leaderboard-leader-score">{leader.points.toLocaleString('en-IN')}<small>points</small></span>
                </Link>
            </section>}

            <section className="leaderboard-board" aria-labelledby="leaderboard-top-heading" aria-busy={refreshing && !data}>
                <div className="leaderboard-board-heading"><h2 id="leaderboard-top-heading">The top 10</h2><span>{data ? `${data.participants} ${data.participants === 1 ? 'contender' : 'contenders'}` : 'Loading rankings'}</span></div>
                {error && <div className="leaderboard-error" role="alert"><AlertCircle size={18} /><p>{data ? 'Showing the last loaded standings. Refresh to try again.' : 'Rankings could not be loaded. Please try again.'}</p><button onClick={refresh} disabled={refreshing}>Retry</button></div>}
                {!data && !error ? <div className="leaderboard-loading" role="status"><span className="sr-only">Loading leaderboard</span>{Array.from({ length: 10 }, (_, index) => <div key={index} className="leaderboard-skeleton animate-pulse motion-reduce:animate-none" aria-hidden="true"><span /><span /><span /></div>)}</div>
                    : data && <Ranking data={data} currentUserId={memberId} />}
                {data && !leader && <p className="leaderboard-board-note">{upcoming ? 'Your place in the spotlight is waiting. Only reviews published from October 31 can earn points.' : 'The first spot is waiting. Share a review and get it approved to join the race.'}</p>}
            </section>

            {data?.member && <section className="leaderboard-personal" aria-label="Your standing">
                <span className="leaderboard-personal-rank">{data.member.rank ? `#${data.member.rank}` : '-'}</span>
                <div><h2>Your standing</h2><p>{upcoming ? 'Your points start at launch.' : data.member.pendingReviews ? `${data.member.pendingReviews} ${data.member.pendingReviews === 1 ? 'review awaits' : 'reviews await'} approval.` : data.member.rank ? `${data.member.reviews} approved reviews` : 'Publish your first qualifying review.'}</p></div>
                <strong>{data.member.points}<small>pts</small></strong>
            </section>}

            {!closed && <Link to="/compose" state={{ composeType: 'review' }} className="leaderboard-create">Write your next review <ArrowUpRight size={18} aria-hidden="true" /></Link>}

            <details className="leaderboard-rules"><summary>How the leaderboard works</summary>
                <ul>
                    <li><Check size={14} /> Only original reviews published from October 31, 2026 count. Older posts, edits, reposts and replies earn no extra points.</li>
                    <li><Check size={14} /> Points reflect reviews that are still published. Deleting a review removes its points. Editing the review requires approval of the updated version.</li>
                    <li><Check size={14} /> Each review earns 10 points after you share it and send the Twitter post link to @iamharryghai for approval.</li>
                    <li><Check size={14} /> Equal scores are ordered by who published their qualifying reviews first. An exact tie uses a stable account order.</li>
                    <li><Check size={14} /> The contest closes at the end of December 10 in India time. The first-place member wins two free movie tickets after pending reviews are verified.</li>
                </ul>
            </details>
            {data && <p className="leaderboard-updated">Last updated {new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(data.updatedAt))} IST</p>}
        </main>
    </div>;
}
