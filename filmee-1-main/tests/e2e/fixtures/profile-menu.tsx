import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import ProfilePage from '../../../pages/Profile';
import { ThemeProvider } from '../../../components/ThemeContext';
import { PwaProvider } from '../../../components/PwaProvider';
import { NetworkProvider, NetworkStatus } from '../../../components/NetworkProvider';
import { RouteVisibility } from '../../../components/RouteVisibility';
import '../../../src/index.css';

const role = new URLSearchParams(location.search).get('role') || 'own';
const initial = role === 'own' || role === 'approver' ? '/profile' : '/profile/avery';

function RetainedProfileFixture() {
    const navigate = useNavigate();
    const current = useLocation();
    const [profileLocation] = useState(current);
    const active = current.pathname !== '/' && current.pathname !== '/leaderboard/approval';
    return <>
        <RouteVisibility.Provider value={active}>
            <div hidden={!active} style={{ overflow: 'hidden', transform: 'translate3d(0,0,0)' }}>
                <Routes location={profileLocation}>
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/profile/:username" element={<ProfilePage />} />
                </Routes>
            </div>
        </RouteVisibility.Provider>
        {!active && <h1>{current.pathname === '/' ? 'Filmee home' : 'Leaderboard approval'}</h1>}
        <nav aria-label="Primary navigation" style={{ position: 'fixed', bottom: 0, left: 0, width: '100%', height: 64, display: 'flex', justifyContent: 'space-around', background: '#0b0910', zIndex: 90 }}>
            <button onClick={() => navigate('/')}>Home</button>
            <button onClick={() => navigate(initial)}>Profile</button>
        </nav>
        <NetworkStatus />
    </>;
}

// All test data and actions are supplied through local route callbacks.
createRoot(document.getElementById('root')!).render(
    <React.StrictMode><ThemeProvider><PwaProvider><NetworkProvider>
        <MemoryRouter initialEntries={[initial]}><RetainedProfileFixture /></MemoryRouter>
    </NetworkProvider></PwaProvider></ThemeProvider></React.StrictMode>,
);
