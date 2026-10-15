import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../../../components/AuthProvider';
import { NetworkProvider } from '../../../components/NetworkProvider';
import { PwaProvider } from '../../../components/PwaProvider';
import { ThemeProvider } from '../../../components/ThemeContext';
import { Layout } from '../../../components/Layout';
import Home from '../../../pages/Home';
import Leaderboard from '../../../pages/Leaderboard';
import Approval from '../../../pages/LeaderboardApproval';
import Profile from '../../../pages/Profile';
import Compose from '../../../pages/Compose';
import '../../../src/index.css';

const route = new URLSearchParams(location.search).get('page') || 'leaderboard';
const demo = new URLSearchParams(location.search).get('raffleDemo');
window.history.replaceState(null, '', (route === 'approval' ? '/leaderboard/approval' : `/${route}`) + (demo ? `?raffleDemo=${demo}` : ''));
createRoot(document.getElementById('root')!).render(<AuthProvider><NetworkProvider><ThemeProvider><PwaProvider>
    <BrowserRouter><Routes><Route element={<Layout />}>
        <Route path="/home" element={<Home />} /><Route path="/leaderboard" element={<Leaderboard />} />
        <Route path="/leaderboard/approval" element={<Approval />} /><Route path="/profile" element={<Profile />} />
        <Route path="/user/:userId" element={<h1>Member profile</h1>} /><Route path="/compose" element={<Compose />} />
    </Route></Routes></BrowserRouter>
</PwaProvider></ThemeProvider></NetworkProvider></AuthProvider>);
