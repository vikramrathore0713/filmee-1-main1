import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowUpRight, Check, RefreshCw, Trophy } from 'lucide-react';
import { useAuth } from '../components/AuthProvider';
import { fetchLeaderboard, readLeaderboardCache } from '../services/leaderboardService';
import type { LeaderboardData } from '../types/leaderboard';
import { LEADERBOARD_APPROVER_ID } from '../utils/leaderboardContest';
import '../src/styles/leaderboard.css';
import { BookMyShowLogo } from '../components/BookMyShowLogo';

export default function Leaderboard() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const memberId = user?.id || '';
    const [data, setData] = useState<LeaderboardData | undefined>(() => readLeaderboardCache(memberId));
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(false);
    const [retry, setRetry] = useState(0);
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const refresh = useCallback(() => setRetry(value => value + 1), []);
    useEffect(() => {
        const controller = new AbortController();
        let loading = false;
        setData(readLeaderboardCache(memberId));
        const load = async () => {
            if (loading || controller.signal.aborted) return;
            loading = true; setRefreshing(true);
            try {
                const next = await fetchLeaderboard(memberId, controller.signal);
                if (!controller.signal.aborted) { setData(next); setError(false); }
            } catch { if (!controller.signal.aborted) setError(true); }
            finally { loading = false; if (!controller.signal.aborted) setRefreshing(false); }
        };
        void load();
        const visible = () => { if (document.visibilityState === 'visible') void load(); };
        const interval = window.setInterval(visible, 60_000);
        window.addEventListener('online', visible); document.addEventListener('visibilitychange', visible);
        return () => { controller.abort(); window.clearInterval(interval); window.removeEventListener('online', visible); document.removeEventListener('visibilitychange', visible); };
    }, [memberId, retry]);
    const filtered = (data?.entries || []).filter(member => `${member.displayName} ${member.username}`.toLowerCase().includes(search.trim().toLowerCase()));
    const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / 50) - 1));
    const upcoming = data?.state === 'upcoming', closed = data?.state === 'closed';
    return <div className="leaderboard-page app-content-inset">
        <header className="leaderboard-header">
            <button className="leaderboard-icon-button" aria-label="Back to Home" onClick={() => navigate('/home')}><ArrowLeft size={20} /></button>
            <span className="leaderboard-header-title"><Trophy size={16} /> Ramayana raffle</span>
            <button className="leaderboard-icon-button" aria-label="Refresh participants" disabled={refreshing} onClick={refresh}><RefreshCw size={18} className={refreshing ? 'animate-spin motion-reduce:animate-none' : ''} /></button>
        </header>
        <main className="leaderboard-content">
            <section className="leaderboard-hero" aria-labelledby="raffle-heading">
                <div className="leaderboard-hero-copy"><span className="leaderboard-eyebrow">Filmee · Ramayana raffle</span><h1 id="raffle-heading">One review.<br />One chance.</h1><p>Share your take on Ramayana.<br />Your next movie could be on us.</p></div>
                <div className="leaderboard-trophy" aria-hidden="true"><Trophy strokeWidth={1.15} /><span>ONE WINNER</span></div>
            </section>
            <section className="leaderboard-prize" aria-label="Raffle prize">
                <div className="leaderboard-prize-body">
                    <span className="leaderboard-eyebrow">The prize</span>
                    <div className="leaderboard-prize-identity">
                        <BookMyShowLogo className="leaderboard-prize-logo" />
                        <h2 className="leaderboard-prize-value" aria-label="₹1,000 BookMyShow Gift Card"><span>₹1,000</span><small>Gift Card</small></h2>
                    </div>
                    <p>One randomly selected, verified participant wins on December 1, 2026. Every approved participant has an equal chance.</p>
                </div>
            </section>
            <div className="leaderboard-dates"><div><span>Opens · 12:00 AM EST</span><strong>4 Nov 2026</strong></div><span className="leaderboard-date-line" aria-hidden="true" /><div><span>Closes · 11:59 PM EST</span><strong>30 Nov 2026</strong></div></div>
            <div className="leaderboard-share-rule"><p>Post a Ramayana review on Filmee, follow <a href="https://x.com/filmeeweb" target="_blank" rel="noopener noreferrer">@filmeeweb on X</a>, and share your review card on your X timeline with the review link and a tag for @filmeeweb. Your review goes directly to <Link to="/profile/teamfilmee">@teamfilmee</Link> for manual verification.</p></div>
            {data && <div className="leaderboard-status" role="status"><span className={`leaderboard-status-dot ${closed ? 'leaderboard-status-closed' : ''}`} /><span>{upcoming ? 'Entries open November 4' : closed ? 'Entries closed · Verification before the December 1 draw' : 'Entries are open'}</span></div>}
            <section className="leaderboard-board" aria-labelledby="participants-heading" aria-busy={refreshing && !data}>
                <div className="leaderboard-board-heading"><h2 id="participants-heading">Approved participants</h2><span>{data ? `${data.participants} participants · ${data.approvedParticipants} verified` : 'Loading participants'}</span></div>
                <label className="raffle-search">Find a participant<input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} placeholder="Name or username" /></label>
                {error && <div className="leaderboard-error" role="alert"><AlertCircle size={18} /><p>{data ? 'Showing the last loaded participants. Refresh to try again.' : 'Participants could not be loaded. Please try again.'}</p><button onClick={refresh} disabled={refreshing}>Retry</button></div>}
                {!data && !error && <p className="raffle-note" role="status">Loading participants…</p>}
                <ul className="raffle-participants" aria-label="Approved participants">{filtered.slice(currentPage * 50, (currentPage + 1) * 50).map(member => <li key={member.userId}>
                    <Link to={`/user/${encodeURIComponent(member.userId)}`}><strong>{member.displayName}{member.userId === memberId ? ' · You' : ''}</strong><span>@{member.username}</span></Link>
                    <span className={member.reviews ? 'raffle-verified' : ''}>{member.reviews ? 'Verified · 1 entry' : 'Awaiting verification'}</span>
                </li>)}</ul>
                {data && !filtered.length && <p className="raffle-note">{search ? 'No matching participants.' : upcoming ? 'The approved participant list opens with the raffle on November 4.' : 'No approved participants yet.'}</p>}
                {filtered.length > 50 && <div className="raffle-pagination"><button disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Previous</button><span>{currentPage * 50 + 1}–{Math.min((currentPage + 1) * 50, filtered.length)} of {filtered.length}</span><button disabled={(currentPage + 1) * 50 >= filtered.length} onClick={() => setPage(currentPage + 1)}>Next</button></div>}
            </section>
            {data?.member && <p className="raffle-note" role="status">{data.member.reviews ? 'Your entry is verified. You have one equal chance in the draw.' : data.member.pendingReviews ? 'Your Ramayana review is in @teamfilmee’s approval queue. Complete the X steps for verification.' : 'Your qualifying Ramayana review will appear here after publication.'}</p>}
            {!closed && <Link to="/compose" state={{ composeType: 'review' }} className="leaderboard-create">Review Ramayana <ArrowUpRight size={18} /></Link>}
            {(user?.id === LEADERBOARD_APPROVER_ID) && <Link className="leaderboard-create" to="/leaderboard/approval">Approvals &amp; winner draw</Link>}
            <details className="leaderboard-rules"><summary>Raffle rules</summary><ul>
                <li><Check size={14} /> Publish an original review of Ramayana on Filmee between November 4 at 12:00 AM and November 30 at 11:59 PM, 2026, fixed EST (UTC−5).</li>
                <li><Check size={14} /> Follow @filmeeweb on X. Share the Ramayana review card on your own public X timeline with its Filmee review link and tag @filmeeweb before entries close.</li>
                <li><Check size={14} /> Your review enters @teamfilmee’s queue automatically. Send your X post link to @teamfilmee on Filmee so the team can check the post, tag, link and follow. A share button tap does not verify these steps.</li>
                <li><Check size={14} /> Verification awards 10 participation points and one raffle entry per person. More reviews or points do not improve your odds. The trophy page lists names; read reviews on the timeline.</li>
                <li><Check size={14} /> Keep your review published. Editing it requires fresh verification; deleting it removes eligibility. Reposts, replies and reviews of other films do not qualify.</li>
                <li><Check size={14} /> @teamfilmee verifies pending entries, then spins the wheel on December 1, 2026. One eligible participant wins a ₹1,000 BMS Gift Card. The saved draw is final.</li>
            </ul></details>
        </main>
    </div>;
}
