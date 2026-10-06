import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { Layout } from '../../../components/Layout';
import { NetworkProvider } from '../../../components/NetworkProvider';
import { ThemeProvider } from '../../../components/ThemeContext';
import MovieDetails from '../../../pages/MovieDetails';
import { LiquidCarousel } from '../../../components/LiquidCarousel';
import '../../../src/index.css';

function Home() {
    const navigate = useNavigate();
    return <><button data-detail-path="/movie/42" onClick={() => navigate('/movie/42')}>Open a film</button>
        <LiquidCarousel movies={[{id: '99', title: 'Known film', poster: '/filmee-mark.svg', backdrop: '/filmee-mark.svg', year: 2020}]} />
    </>;
}

createRoot(document.getElementById('root')!).render(
    <NetworkProvider><ThemeProvider><MemoryRouter initialEntries={['/home']}>
        <Routes><Route element={<Layout />}>
            <Route path="/home" element={<Home />} />
            <Route path="/movie/:id" element={<MovieDetails />} />
        </Route></Routes>
    </MemoryRouter></ThemeProvider></NetworkProvider>,
);
