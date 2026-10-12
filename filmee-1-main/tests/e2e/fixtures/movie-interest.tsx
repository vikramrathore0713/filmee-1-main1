import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import MovieDetails from '../../../pages/MovieDetails';
import { LiquidNavigation } from '../../../components/LiquidNavigation';
import '../../../src/index.css';

// Browser tests replace account and save callbacks; this fixture makes no social writes.
const requestedId = new URLSearchParams(location.search).get('id') || '42';
const movieId = /^\d+$/.test(requestedId) ? requestedId : '42';
createRoot(document.getElementById('root')!).render(
    <MemoryRouter initialEntries={[`/movie/${movieId}`]}>
        <LiquidNavigation />
        <Routes>
            <Route path="/movie/:id" element={<MovieDetails />} />
            <Route path="/profile" element={<h1>Your profile</h1>} />
        </Routes>
    </MemoryRouter>,
);
