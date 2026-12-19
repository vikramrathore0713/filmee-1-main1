import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

/** Stable route content isolates shell timing from network/auth responses. */
export default function RootScreen() {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const [params, setParams] = useSearchParams();
    const [draft, setDraft] = useState('');
    const interest = pathname === '/filmee-interest';
    const tabKey = interest ? 'interest' : 'tab';
    return <main className="min-h-dvh bg-background" data-test-root-screen>
        <header className="sticky top-0 bg-background p-5">
            <h1>{interest ? 'FILMEE Interest' : 'Box Office Collections'}</h1>
            <button onClick={() => navigate('/home')}>Home screen</button>
            <button onClick={() => navigate('/filmee-interest')}>FILMEE Interest screen</button>
            <button onClick={() => navigate('/box-office')}>Collections screen</button>
            <button onClick={() => navigate('/movie/42')}>Open movie</button>
            <button onClick={() => setParams(params.has(tabKey) ? {} : {[tabKey]: interest ? 'filmee' : 'predictions'}, {replace: true})}>Change screen tab</button>
        </header>
        <input aria-label={`${pathname} draft`} value={draft} onChange={event => setDraft(event.target.value)} />
        <p data-test-screen-tab>{params.get(tabKey) ?? 'default'}</p>
        {Array.from({length: 20}, (_, index) => <section className="h-52 bg-card p-6" key={index}>Loaded film {index}</section>)}
    </main>;
}
