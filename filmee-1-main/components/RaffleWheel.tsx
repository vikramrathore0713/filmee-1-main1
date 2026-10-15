import { isRaffleDemo } from '../services/raffleDemo';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { LeaderboardEntry, RaffleDraw } from '../types/leaderboard';
import { drawRaffle, fetchRaffleDraw } from '../services/raffleDrawService';
import { fetchLeaderboard } from '../services/leaderboardService';
import { LEADERBOARD_CONTEST } from '../utils/leaderboardContest';

export function RaffleWheel({ revision = 0, onFinalized }: { revision?: number; onFinalized?: (finalized: boolean) => void }) {
    const demo = isRaffleDemo();
    const canvas = useRef<HTMLCanvasElement>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const lock = useRef(false);
    const [pool, setPool] = useState<LeaderboardEntry[]>([]);
    const [saved, setSaved] = useState<RaffleDraw | null>(null);
    const [loading, setLoading] = useState(true);
    const [spinning, setSpinning] = useState(false);
    const [rotation, setRotation] = useState(0);
    const [confirmed, setConfirmed] = useState(false);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);
    const [now, setNow] = useState(Date.now());
    useEffect(() => { const tick = setInterval(() => setNow(Date.now()), 30_000); return () => { clearInterval(tick); clearTimeout(timer.current); }; }, []);
    useEffect(() => {
        let cancelled = false;
        setLoading(true); setError(''); setConfirmed(false);
        void Promise.all([fetchLeaderboard(), fetchRaffleDraw()]).then(([data, result]) => {
            if (cancelled) return;
            setPool(data.entries.filter(member => member.reviews > 0).sort((a, b) => a.userId.localeCompare(b.userId, 'en'))); setSaved(result); onFinalized?.(Boolean(result));
        }).catch(() => { if (!cancelled) setError('The verified pool or saved result could not be loaded. Refresh before drawing.'); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [revision, retry, onFinalized]);
    useEffect(() => {
        const ctx = canvas.current?.getContext('2d');
        if (!ctx) return;
        const count = pool.length || 1;
        const colors = ['#564067', '#71547f', '#967b9d', '#b09a75', '#72593f', '#3a505c'];
        ctx.clearRect(0, 0, 760, 760);
        for (let index = 0; index < count; index++) {
            const start = index * 2 * Math.PI / count - Math.PI / 2, end = (index + 1) * 2 * Math.PI / count - Math.PI / 2;
            ctx.beginPath(); ctx.moveTo(380, 380); ctx.arc(380, 380, 375, start, end); ctx.closePath(); ctx.fillStyle = colors[index % colors.length]; ctx.fill();
            // Every entry has a segment. Dense wheels use numbers; the searchable
            // list retains full names and the saved result always shows the winner.
            if (count <= 100) {
                ctx.save(); ctx.translate(380, 380); ctx.rotate((start + end) / 2); ctx.textAlign = 'right'; ctx.fillStyle = '#fff';
                ctx.font = `${count > 40 ? 13 : 19}px sans-serif`;
                const label = pool[index] ? (count > 40 ? String(index + 1) : pool[index].displayName) : 'Awaiting entries';
                ctx.fillText(label, 350, 6, 200); ctx.restore();
            }
        }
    }, [pool]);
    const spin = async () => {
        if (lock.current || loading || saved || error || !confirmed || (!demo && now < Date.parse(LEADERBOARD_CONTEST.drawsAt)) || (demo && pool.length !== 20)) return;
        lock.current = true; setSpinning(true); setError('');
        try {
            // Commit first: closing, refreshing or a second tab cannot reroll a result.
            const result = await drawRaffle();
            setPool(result.pool); onFinalized?.(true);
            const index = result.pool.findIndex(member => member.userId === result.draw.winnerId);
            setRotation(2160 + (360 - (Math.max(index, 0) + .5) * 360 / result.pool.length));
            const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 20 : 5100;
            timer.current = setTimeout(() => { setSaved(result.draw); setSpinning(false); lock.current = false; }, delay);
        } catch (reason) {
            setSpinning(false); lock.current = false; setConfirmed(false);
            setError((reason as { code?: string }).code === 'permission-denied'
                ? 'The draw could not be saved. @teamfilmee needs the updated raffle permissions; drawing also requires December 1 EST or later.'
                : 'The draw is unconfirmed. Refresh to check the saved result before trying again.');
        }
    };
    return <section className="raffle-wheel-section" aria-labelledby="draw-heading">
        <h2 id="draw-heading">{demo ? 'Preview test draw' : 'The December 1 draw'}</h2>
        <p className="raffle-note">{pool.length} verified {pool.length === 1 ? 'participant' : 'participants'} · one equal segment per person. All entries are included, even when names are too small to label.</p>
        <div className="raffle-wheel"><canvas ref={canvas} width={760} height={760} style={{ transform: `rotate(${rotation}deg)` }} aria-label={`Raffle wheel with ${pool.length} equal entries`} role="img" /><span className="raffle-wheel-center">{spinning ? 'Drawing…' : `${pool.length} entries`}</span></div>
        {loading && <p role="status">Loading verified entries and saved result…</p>}
        {error && <div className="leaderboard-error" role="alert"><p>{error}</p><button disabled={spinning} onClick={() => setRetry(value => value + 1)}>Refresh draw</button></div>}
        {saved && !spinning ? <div className="raffle-winner" role="status"><p>{demo ? 'Test winner · no real prize awarded' : 'Winner · ₹800 BookMyShow voucher'}</p><Link to={`/user/${encodeURIComponent(saved.winnerId)}`}><strong>{saved.winnerName}</strong>@{saved.winnerUsername}</Link><p className="raffle-note">Draw saved from {saved.poolSize} verified participants. This result cannot be replaced by another spin.</p></div> : <>
            <p className="raffle-note">{demo ? 'Approve all 20 dummy participants to unlock the test spinner now.' : 'Entries close November 30 at 11:59 PM EST. Drawing opens December 1 at 12:00 AM EST.'}</p>
            <label className="approval-confirm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={loading || spinning || Boolean(error)} /><span>I have finished checking the X steps. Only verified participants will be included, with one entry each. This draw is final.</span></label>
            <button className="approval-approve" disabled={loading || spinning || !pool.length || !confirmed || Boolean(error) || (!demo && now < Date.parse(LEADERBOARD_CONTEST.drawsAt)) || (demo && pool.length !== 20)} onClick={() => void spin()}>{spinning ? 'Saving and drawing…' : 'Spin for one winner'}</button>
        </>}
        <details className="leaderboard-rules"><summary>All verified names ({pool.length})</summary><ol className="raffle-pool-names">{pool.map((member, index) => <li key={member.userId}>{index + 1}. {member.displayName} · @{member.username}</li>)}</ol></details>
    </section>;
}
