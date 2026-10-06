import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import MovieDetails from '../../../pages/MovieDetails';
import { LiquidNavigation } from '../../../components/LiquidNavigation';
import '../../../src/index.css';

// Browser tests replace account and save callbacks; this fixture makes no social writes.
createRoot(document.getElementById('root')!).render(
    <MemoryRouter initialEntries={['/movie/42']}>
        <LiquidNavigation />
        <Routes>
            <Route path="/movie/:id" element={<MovieDetails />} />
            <Route path="/profile" element={<h1>Your profile</h1>} />
        </Routes>
    </MemoryRouter>,
);
