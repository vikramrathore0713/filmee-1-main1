import { isRaffleDemo, rafflePreviewAvailable, resetRaffleDemo } from '../services/raffleDemo';
export function RafflePreviewBanner() {
    if (!rafflePreviewAvailable) return null;
    return isRaffleDemo() ? <aside className="raffle-preview-banner" aria-label="Preview test">
        <strong>Preview test · 20 dummy participants</strong>
        <p>Approve each test entry, check the trophy list, then spin after all 20 are approved. Test drawing is open now. Real accounts and the real draw are separate.</p>
        <div><a href="/leaderboard/approval?raffleDemo=1">Test approvals</a><a href="/leaderboard?raffleDemo=1">Trophy list</a><button onClick={resetRaffleDemo}>Reset test</button><a href="/leaderboard?raffleDemo=0">Exit test</a></div>
    </aside> : <aside className="raffle-preview-banner"><a href="/leaderboard/approval?raffleDemo=1">Try the preview with 20 dummy participants</a></aside>;
}
