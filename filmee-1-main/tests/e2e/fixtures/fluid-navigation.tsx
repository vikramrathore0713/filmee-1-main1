import { StrictMode, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { Layout } from '../../../components/Layout';
import { RetainedRouteOutlet } from '../../../components/RetainedRouteOutlet';
import { NetworkProvider } from '../../../components/NetworkProvider';
import { ReviewRouteStack } from '../../../components/ReviewRouteStack';
import { TweetDetail } from '../../../components/TweetDetail';
import { UpcomingReleasesDialog } from '../../../components/UpcomingReleasesDialog';
import '../../../src/index.css';

const Popular = lazy(() => import('./fluid-destination'));
const Interest = lazy(() => import('./root-screen-destination'));
const Collections = lazy(() => import('./root-screen-destination'));
const Landing = lazy(() => import('../../../pages/Landing'));
const Login = lazy(() => import('../../../pages/Login'));
const Signup = lazy(() => import('../../../pages/Signup'));
const tweet = {id: 'seed-dialog', user: 'Avery', username: 'avery', userAvatar: '/filmee-mark.svg', text: 'Already available dialog text.', createdAt: '2026-10-04T00:00:00Z', likes: 2, comments: 3, reposts: 0};
function Feed() {
    const navigate = useNavigate();
    const [filter, setFilter] = useState('Following');
    const [draft, setDraft] = useState('');
    const [open, setOpen] = useState(false);
    const [calendar, setCalendar] = useState(false);
    const [instance] = useState(() => Math.random().toString(36));
    return <main className="min-h-dvh bg-background" data-test-feed data-test-instance={instance}>
        <header className="sticky top-0 bg-background p-5"><h1>Filmee Home</h1><button onClick={() => setFilter('For you')}>Filter: {filter}</button>
        <button onClick={() => navigate('/popular')}>Explore Popular</button>
        <button onClick={() => navigate('/filmee-interest')}>FILMEE Interest screen</button>
        <button onClick={() => navigate('/box-office')}>Collections screen</button>
        <button onClick={() => navigate('/search?q=horizon')}>Search films</button>
        <button onClick={() => navigate('/movie/42')}>Open movie</button>
        <button onClick={() => navigate('/review')}>Write review</button>
        <button onClick={() => setOpen(true)}>Open dialog</button>
        <button onClick={() => setCalendar(true)}>Open calendar</button>
        </header><input aria-label="Post draft" value={draft} onChange={event => setDraft(event.target.value)} />
        <img src="/filmee-mark.svg" alt="Retained poster" width="60" height="60" />
        {Array.from({length: 20}, (_, index) => <section className="h-52 bg-card p-6" key={index}>Loaded post {index}</section>)}
        <TweetDetail tweet={tweet} isOpen={open} onClose={() => setOpen(false)} />
        <UpcomingReleasesDialog isOpen={calendar} onClose={() => setCalendar(false)} />
    </main>;
}
function Detail({name}: {name: string}) {
    const navigate = useNavigate();
    const [value, setValue] = useState('');
    return <main className="min-h-dvh bg-background p-6" data-test-detail>
        <button onClick={() => navigate(-1)}>Back</button><h1>{name}</h1>
        <input aria-label={`${name} state`} value={value} onChange={event => setValue(event.target.value)} />
        <button onClick={() => navigate('/person/7')}>Open person</button>
        {Array.from({length: 12}, (_, index) => <section className="h-52" key={index}>{name} section {index}</section>)}
    </main>;
}
function Fixture() {
    const [scope, setScope] = useState('viewer');
    useEffect(() => { const reset = () => setScope('second-viewer'); window.addEventListener('test:account-change', reset); return () => window.removeEventListener('test:account-change', reset); }, []);
    return <NetworkProvider><BrowserRouter><ReviewRouteStack>{location => <Routes location={location}>
        <Route element={<RetainedRouteOutlet key={scope} publicFlow fallback={<p>Loading</p>} />}>
            <Route path="/" element={<Landing />} /><Route path="/login" element={<Login />} /><Route path="/signup" element={<Signup />} /><Route path="/verify-email" element={<h1>Verify your email</h1>} />
        </Route>
        <Route element={<Layout key={scope} />}>
            <Route path="/home" element={<Feed />} /><Route path="/popular" element={<Popular />} />
            <Route path="/filmee-interest" element={<Interest />} /><Route path="/box-office" element={<Collections />} />
            <Route path="/profile" element={<Detail name="Profile" />} /><Route path="/notifications" element={<Detail name="Notifications" />} />
            <Route path="/search" element={<Detail name="Search" />} /><Route path="/movie/:id" element={<Detail name="Movie" />} />
            <Route path="/review" element={<Detail name="Write review" />} />
            <Route path="/person/:id" element={<Detail name="Person" />} />
            <Route path="*" element={<Navigate to="/home" replace />} />
        </Route>
    </Routes>}</ReviewRouteStack></BrowserRouter></NetworkProvider>;
}
document.documentElement.className = 'dark';
const entry = new URLSearchParams(location.search).get('entry');
if (entry) window.history.replaceState({}, '', entry);
createRoot(document.getElementById('root')!).render(<StrictMode><Fixture /></StrictMode>);
