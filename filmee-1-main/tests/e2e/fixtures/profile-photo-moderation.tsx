import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProfilePage from '../../../pages/Profile';
import { ThemeProvider } from '../../../components/ThemeContext';
import { PwaProvider } from '../../../components/PwaProvider';
import { NetworkProvider, NetworkStatus } from '../../../components/NetworkProvider';
import '../../../src/index.css';

// Each browser test supplies local callbacks; this fixture performs no live writes.
const own = !new URLSearchParams(location.search).has('other');
createRoot(document.getElementById('root')!).render(
    <React.StrictMode><ThemeProvider><PwaProvider><NetworkProvider>
        <MemoryRouter initialEntries={[own ? '/profile' : '/profile/avery']}>
            <Routes><Route path="/profile" element={<ProfilePage />} />
                <Route path="/profile/:username" element={<ProfilePage />} />
                <Route path="/login" element={<h1>Sign in</h1>} />
                <Route path="/" element={<h1>Home</h1>} /></Routes>
            <NetworkStatus />
        </MemoryRouter>
    </NetworkProvider></PwaProvider></ThemeProvider></React.StrictMode>,
);
