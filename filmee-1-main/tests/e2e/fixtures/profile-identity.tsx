import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { RetainedRouteOutlet } from '../../../components/RetainedRouteOutlet';
import { HomeFeedPost } from '../../../components/HomeFeedPost';
import { NetworkProvider, NetworkStatus } from '../../../components/NetworkProvider';
import { ThemeProvider } from '../../../components/ThemeContext';
import { PwaProvider } from '../../../components/PwaProvider';
import ProfilePage from '../../../pages/Profile';
import type { FeedItem } from '../../../types';
import '../../../src/index.css';

const historicalPost: FeedItem = { type: 'dialog', id: 'historical', payload: {
    id: 'historical', userId: 'permanent-account', username: 'kaushal23', user: 'Kaushal',
    text: 'A historical post from the same account.', userAvatar: '/filmee-mark.svg',
    createdAt: '2026-10-10T10:00:00.000Z', likes: 1, likedBy: [], reposts: 0, comments: 0,
} };
function Home() { return <main><h1>Home feed</h1><HomeFeedPost item={historicalPost} onAction={() => {}} /></main>; }
function Navigation() {
    const navigate = useNavigate();
    return <nav style={{ position: 'sticky', top: 0, zIndex: 900, background: 'var(--background)' }}>
        <button onClick={() => navigate('/home')}>Return to Home</button>
    </nav>;
}

// Tests intercept mockDb with local data; real retained routing keeps old pages
// mounted during/after Back. No production account or content is mutated.
const mode = new URLSearchParams(location.search).get('mode');
window.history.replaceState(null, '', `${mode ? '/profile/kaushal23' : '/home'}${location.search}`);
createRoot(document.getElementById('root')!).render(
    <NetworkProvider><ThemeProvider><PwaProvider><BrowserRouter>
        <Navigation /><Routes><Route element={<RetainedRouteOutlet />}>
            <Route path="/home" element={<Home />} />
            <Route path="/profile/:username" element={<ProfilePage />} />
            <Route path="/user/:userId" element={<ProfilePage />} />
        </Route></Routes><NetworkStatus />
    </BrowserRouter></PwaProvider></ThemeProvider></NetworkProvider>,
);
