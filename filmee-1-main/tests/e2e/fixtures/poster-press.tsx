// Component-only browser fixture; no social writes or production route.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, useLocation } from 'react-router-dom';
import { PosterPressFeedback } from '../../../components/PosterPressFeedback';
import { FilmPoster } from '../../../components/FilmPoster';
import { GlassFeedCard } from '../../../components/GlassFeedCard';
import { LiquidCarousel } from '../../../components/LiquidCarousel';
import '../../../src/index.css';

function Fixture() {
    const [opens, setOpens] = useState(0);
    const location = useLocation();
    const open = () => setOpens(count => count + 1);
    return <>
        <PosterPressFeedback />
        <main className="mx-auto max-w-xl space-y-5 p-5 pb-20">
            <output data-opens>{opens}</output><output data-path>{location.pathname}</output>
            <button data-poster-pressable className="pressable block w-36 text-left" onClick={open} aria-label="Discovery poster">
                <FilmPoster src="/filmee-mark.svg" title="Discovery film" className="w-full" />
                <span className="block py-3">Discovery film</span>
            </button>
            <Link data-poster-pressable to="/movie/42" className="block w-36" aria-label="Poster link">
                <FilmPoster src="/filmee-mark.svg" title="Linked film" className="w-full" />
                <span>Linked film</span>
            </Link>
            <LiquidCarousel onMovieClick={open} movies={[
                { id: '42', title: 'Carousel film', poster: '/filmee-mark.svg', year: 2026 },
                { id: '43', title: 'Next film', poster: '/filmee-mark.svg', year: 2026 },
            ]} />
            {(['default', 'home'] as const).map(variant => <GlassFeedCard key={variant} variant={variant} id={variant}
                user={{ name: 'Film viewer', username: 'viewer', avatar: '/filmee-mark.svg' }}
                content="Full Review interaction remains separate from movie navigation." timestamp="Now"
                movie={{ title: `${variant} film`, poster: '/filmee-mark.svg', year: 2026, rating: 4 }}
                stats={{ likes: 0, retweets: 0, comments: 0 }} onMovieClick={open} onLike={async () => undefined} />)}
            <div className="h-[100vh]" aria-hidden="true" />
        </main>
    </>;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><Fixture /></BrowserRouter>);
