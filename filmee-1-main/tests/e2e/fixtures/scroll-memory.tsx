import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { RouteScrollRestoration } from '../../../components/RouteScrollRestoration';
import { ReviewShareSheet } from '../../../components/ReviewShareSheet';
import { installVisualViewportCssVariableSync } from '../../../utils/visualViewport';
import type { Review } from '../../../types';
import '../../../src/index.css';

// Keep the real browser history/sentinel interaction, independent of auth/data.
window.history.replaceState(null, '', '/start');
installVisualViewportCssVariableSync();

const review: Review = {
    id: 'scroll-share-fixture', movieId: '27205', movieTitle: 'Inception', movieYear: 2010,
    moviePoster: '/scroll-qa/poster.svg', movieBackdrop: '/scroll-qa/backdrop.svg',
    rating: 4, userId: 'fixture-author', userDisplayName: 'Film fan',
    userUsername: 'filmfan', text: 'A film I keep returning to.',
    createdAt: '2026-10-01T00:00:00.000Z', likes: 0, likedBy: [], comments: 0,
    reposts: 0, repostedBy: [],
};

function Shell() {
    const navigate = useNavigate();
    return <>
        <RouteScrollRestoration scope="browser-fixture" />
        <nav style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 10, background: '#171717' }}>
            <button onClick={() => navigate('/home')}>Home tab</button>
            <button onClick={() => navigate('/popular')}>Popular tab</button>
            <button onClick={() => navigate(-1)}>Go back</button>
        </nav>
        <main id="main-content"><Outlet /></main>
    </>;
}

function Feed() {
    const [ready, setReady] = useState(false);
    const [open, setOpen] = useState(false);
    useEffect(() => {
        const timer = window.setTimeout(() => setReady(true), 350);
        return () => window.clearTimeout(timer);
    }, []);
    return <>
        {ready ? <div data-feed-ready>{Array.from({ length: 30 }, (_, i) =>
            <article key={i} style={{ height: 240, padding: 24, borderBottom: '1px solid #444' }}>
                <h2>Review {i + 1}</h2>
                <button onClick={() => setOpen(true)}>Share review {i + 1}</button>
            </article>,
        )}</div> : <p>Loading community posts</p>}
        <ReviewShareSheet isOpen={open} onClose={() => setOpen(false)} review={review} isSpoilerRevealed />
    </>;
}

createRoot(document.getElementById('root')!).render(
    <React.StrictMode><BrowserRouter><Routes><Route element={<Shell />}>
        <Route path="/start" element={<Navigate to="/home" />} />
        <Route path="/home" element={<Feed />} />
        <Route path="/popular" element={<div style={{ height: 3600 }}><h1>Popular films</h1></div>} />
    </Route></Routes></BrowserRouter></React.StrictMode>,
);
