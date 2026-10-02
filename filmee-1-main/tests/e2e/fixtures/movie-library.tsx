import React from 'react';
import { createRoot } from 'react-dom/client';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import MovieDetails from '../../../pages/MovieDetails';
import Profile from '../../../pages/Profile';
import { ThemeProvider } from '../../../components/ThemeContext';
import { PwaProvider } from '../../../components/PwaProvider';
import '../../../src/index.css';

// All account/database modules are replaced with isolated browser-test adapters.
const mediaType = new URLSearchParams(location.search).get('type') === 'tv' ? 'tv' : 'movie';
createRoot(document.getElementById('root')!).render(
    <ThemeProvider><PwaProvider><MemoryRouter initialEntries={[`/${mediaType}/42`]}>
        <Link to="/profile" className="fixed bottom-2 right-2 z-[100] rounded-lg bg-card p-3">My library</Link>
        <Routes>
            <Route path="/movie/:id" element={<MovieDetails />} />
            <Route path="/tv/:id" element={<MovieDetails />} />
            <Route path="/profile" element={<Profile />} />
        </Routes>
    </MemoryRouter></PwaProvider></ThemeProvider>,
);
