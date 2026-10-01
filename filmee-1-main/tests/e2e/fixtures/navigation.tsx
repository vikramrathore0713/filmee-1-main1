import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { Layout } from '../../../components/Layout';
import { NetworkProvider } from '../../../components/NetworkProvider';
import { ThemeProvider } from '../../../components/ThemeContext';
import MovieDetails from '../../../pages/MovieDetails';
import '../../../src/index.css';

function Home() {
    const navigate = useNavigate();
    return <button data-detail-path="/movie/42" onClick={() => navigate('/movie/42')}>Open a film</button>;
}

createRoot(document.getElementById('root')!).render(
    <NetworkProvider><ThemeProvider><MemoryRouter initialEntries={['/home']}>
        <Routes><Route element={<Layout />}>
            <Route path="/home" element={<Home />} />
            <Route path="/movie/:id" element={<MovieDetails />} />
        </Route></Routes>
    </MemoryRouter></ThemeProvider></NetworkProvider>,
);
