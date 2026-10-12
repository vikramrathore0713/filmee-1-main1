// Component-only browser fixture; no services or social writes.
import React, { Profiler, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HomeNowStage } from '../../../components/HomeNowStage';
import type { CarouselMovie } from '../../../components/LiquidCarousel';
import '../../../src/index.css';
import { installPosterPressFeedback } from '../../../utils/posterPressFeedback';
installPosterPressFeedback(document);
const metrics = { commits: 0 };
(window as Window & { __carouselMetrics?: typeof metrics }).__carouselMetrics = metrics;

const params = new URLSearchParams(location.search);
document.documentElement.className = params.get('theme') === 'light' ? 'light' : 'dark';
const poster = params.get('poster') || `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="112" height="168"><defs><linearGradient id="p" x2="1" y2="1"><stop stop-color="#282538"/><stop offset="1" stop-color="#876471"/></linearGradient></defs><rect width="112" height="168" fill="url(#p)"/><circle cx="56" cy="68" r="28" fill="#bbaba2"/><text x="56" y="139" fill="white" font-size="12" text-anchor="middle">FILMEE</text></svg>')}`;
const backdrop = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="room"><stop stop-color="#8c8893"/><stop offset="1" stop-color="#ece2d2"/></linearGradient></defs><rect width="640" height="360" fill="url(#room)"/><path d="M0 30H640M30 0V360M350 0V360" stroke="#746d76" stroke-width="9"/><ellipse cx="467" cy="139" rx="56" ry="72" fill="#b89581"/><path d="M360 360V263Q460 170 574 263V360" fill="#383c47"/></svg>')}`;
const brightBackdrop = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#fff"/></svg>')}`;
const movies: CarouselMovie[] = [
    { id: '1', title: 'Drishyam: The Conclusion', year: 2026, rating: 10, filmeeReviewCount: 3, media_type: 'movie', poster, backdrop },
    { id: '2', title: 'Jenny', releaseDate: '2026-10-04', isUpcoming: true, interestCount: 1000, media_type: 'movie', poster },
    { id: '3', title: 'An extraordinarily long film title that spans many words', year: 2026, rating: 8.7, filmeeReviewCount: 1, media_type: 'movie', poster: '' },
    { id: '4', title: 'New series', year: 2026, rating: 8.5, media_type: 'tv', poster, backdrop: '/missing-compact-backdrop.jpg' },
    { id: '5', title: 'Missing artwork', releaseDate: '2026-10-09', isUpcoming: true, media_type: 'movie', poster: '/missing-compact-poster.jpg', backdrop: '/missing-compact-backdrop.jpg' },
    { id: '6', title: 'Other Mommy', releaseDate: '2026-10-09', isUpcoming: true, media_type: 'movie', poster, backdrop: brightBackdrop },
];
function Carousel() {
    const [loading, setLoading] = useState(params.has('loading'));
    const [reviewCount, setReviewCount] = useState(3);
    (window as Window & { __refreshTrending?: () => void }).__refreshTrending = () => setReviewCount(count => count + 1);
    (window as Window & { __setTrendingLoading?: (loading: boolean) => void }).__setTrendingLoading = setLoading;
    const currentMovies = movies.map((movie, index) => index === 0 ? { ...movie, filmeeReviewCount: reviewCount } : movie);
    const artworkMovies = params.has('failArtwork')
        ? currentMovies.map(movie => ({ ...movie, poster, backdrop: poster, image: poster }))
        : params.has('stableArtwork') ? currentMovies.map(movie => ({ ...movie, poster, backdrop })) : currentMovies;
    const displayedMovies = params.has('loading') && loading ? [] : artworkMovies;
    return <div className="app-shell filmee-home">
        <main className="home-layout mx-auto max-w-[74rem]">
            <Profiler id="Trending" onRender={() => { metrics.commits += 1; }}>
                <HomeNowStage movies={displayedMovies} isLoading={loading} />
            </Profiler>
            <section className="home-stream" style={params.has('scroll') ? { minHeight: '180vh' } : undefined}><div className="home-stream-heading"><h2>From your community</h2></div></section>
        </main>
        {loading && <button type="button" onClick={() => setLoading(false)}>Show titles</button>}
    </div>;
}
createRoot(document.getElementById('root')!).render(<MemoryRouter><Routes>
    <Route path="/" element={<Carousel />} />
    <Route path="/:kind/:id" element={<h1>Film detail</h1>} />
</Routes></MemoryRouter>);
