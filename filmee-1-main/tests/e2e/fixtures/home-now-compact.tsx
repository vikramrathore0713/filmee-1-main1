// Component-only browser fixture; no services or social writes.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HomeNowStage } from '../../../components/HomeNowStage';
import type { CarouselMovie } from '../../../components/LiquidCarousel';
import '../../../src/index.css';

const params = new URLSearchParams(location.search);
document.documentElement.className = params.get('theme') === 'light' ? 'light' : 'dark';
const poster = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="112" height="168"><defs><linearGradient id="p" x2="1" y2="1"><stop stop-color="#282538"/><stop offset="1" stop-color="#876471"/></linearGradient></defs><rect width="112" height="168" fill="url(#p)"/><circle cx="56" cy="68" r="28" fill="#bbaba2"/><text x="56" y="139" fill="white" font-size="12" text-anchor="middle">FILMEE</text></svg>')}`;
const movies: CarouselMovie[] = [
    { id: '1', title: 'Drishyam: The Conclusion', year: 2026, rating: 10, filmeeReviewCount: 3, media_type: 'movie', poster },
    { id: '2', title: 'Other Mommy', releaseDate: '2026-10-09', isUpcoming: true, interestCount: 1000, media_type: 'movie', poster },
    { id: '3', title: 'An extraordinarily long film title that spans many words', year: 2026, rating: 8.7, filmeeReviewCount: 1, media_type: 'movie', poster: '' },
    { id: '4', title: 'New series', year: 2026, rating: 8.5, media_type: 'tv', poster },
];
function Carousel() {
    const [loading, setLoading] = useState(params.has('loading'));
    return <div className="app-shell filmee-home">
        <main className="home-layout mx-auto max-w-[74rem]">
            <HomeNowStage movies={movies} isLoading={loading} />
            <section className="home-stream"><div className="home-stream-heading"><h2>From your community</h2></div></section>
        </main>
        {loading && <button type="button" onClick={() => setLoading(false)}>Show titles</button>}
    </div>;
}
createRoot(document.getElementById('root')!).render(<MemoryRouter><Routes>
    <Route path="/" element={<Carousel />} />
    <Route path="/:kind/:id" element={<h1>Film detail</h1>} />
</Routes></MemoryRouter>);
