import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { NetworkProvider } from '../../../components/NetworkProvider';
import { AuthProvider } from '../../../components/AuthProvider';
import { ThemeProvider } from '../../../components/ThemeContext';
import { PwaProvider } from '../../../components/PwaProvider';
import { ReviewRouteStack } from '../../../components/ReviewRouteStack';
import { useReviewNavigation } from '../../../components/ReviewNavigation';
import { RetainedRouteOutlet } from '../../../components/RetainedRouteOutlet';
import Home from '../../../pages/Home';
import Profile from '../../../pages/Profile';
import ReviewDetailPage from '../../../pages/ReviewDetailPage';
import '../../../src/index.css';

function TestNavigation() {
    const navigate = useNavigate();
    const reviewNavigation = useReviewNavigation();
    return <nav aria-label="Test navigation" hidden={reviewNavigation?.active}
        style={{ position: 'sticky', top: 0, zIndex: 900, background: 'var(--background)' }}>
        <button onClick={() => navigate('/home')}>Go to feed</button>
        <button onClick={() => navigate('/profile')}>Go to profile</button>
    </nav>;
}

function App() {
    return <ReviewRouteStack>{background => <>
        <TestNavigation />
        <Routes location={background}><Route element={<RetainedRouteOutlet />}>
            <Route path="/profile" element={<Profile />} />
            <Route path="/home" element={<Home />} />
            <Route path="/review/:reviewId" element={<ReviewDetailPage />} />
        </Route></Routes>
    </>}</ReviewRouteStack>;
}

// Tests replace mockDb with in-memory posts. No production data is read/written.
// Use real browser history because premium review navigation checks history keys.
window.history.replaceState(null, '', `/profile${location.search}`);
createRoot(document.getElementById('root')!).render(
    <AuthProvider><NetworkProvider><ThemeProvider><PwaProvider><BrowserRouter><App /></BrowserRouter></PwaProvider></ThemeProvider></NetworkProvider></AuthProvider>,
);
