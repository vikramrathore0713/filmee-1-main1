// Isolated component fixture: sample data and local callbacks, no social writes.
// This HTML is a Vite test entry, not a production route or build entry.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { FeedPost } from '../../../components/FeedPost';
import { AppHeader } from '../../../components/AppHeader';
import { BottomNavigation } from '../../../components/BottomNavigation';
import { HomeNowStage } from '../../../components/HomeNowStage';
import type { CarouselMovie } from '../../../components/LiquidCarousel';
import { fetchTrendingMovies } from '../../../services/trendingMovieService';
import { FeedSkeleton } from '../../../components/FeedSkeleton';
import '../../../src/index.css';

const avatar = (seed: string) => `https://api.dicebear.com/7.x/thumbs/svg?seed=${seed}`;
const trending = [
    {
        id: '27205',
        title: 'Inception',
        year: 2010,
        rating: 8.4,
        poster: 'https://image.tmdb.org/t/p/w500/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg',
        backdrop: 'https://image.tmdb.org/t/p/w1280/s3TBrRGB1iav7gFOCNx3H31MoES.jpg',
        media_type: 'movie',
        filmeeReviewCount: 28,
    },
    {
        id: '157336',
        title: 'Interstellar',
        year: 2014,
        rating: 8.7,
        poster: 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',
        backdrop: 'https://image.tmdb.org/t/p/w1280/xJHokMbljvjADYdit5fK5VQsXEG.jpg',
        media_type: 'movie',
        filmeeReviewCount: 41,
    },
];
const samples = [
    {
        id: 'sample-endgame',
        user: { name: 'Harry Ghai', username: 'iamharryghai', avatar: avatar('Harry'), verificationBadge: 'blue' as const },
        timestamp: '4d',
        content: 'This is one of my top 10 movies ever. Peak theatre experience which is unforgettable. Love this 3000.',
        movie: { title: 'Avengers: Endgame', year: 2019, rating: 4, poster: 'https://image.tmdb.org/t/p/w500/or06FN3Dka5tukK1e9sl16pB3iy.jpg', backdrop: 'https://image.tmdb.org/t/p/w1280/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg' },
        stats: { comments: 12, retweets: 4, likes: 38 },
    },
    {
        id: 'sample-short',
        user: { name: 'Avery Stone', username: 'avery', avatar: avatar('Avery') },
        timestamp: '1h',
        content: 'Peak cinema.',
        movie: { title: 'Interstellar', year: 2014, rating: 3, poster: 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg', backdrop: 'https://image.tmdb.org/t/p/w1280/xJHokMbljvjADYdit5fK5VQsXEG.jpg' },
        stats: { comments: 5, retweets: 0, likes: 18 },
        isRetweet: true,
        retweetedBy: 'Test',
    },
    {
        id: 'sample-long',
        user: { name: 'An exceptionally long cinephile display name', username: 'an_exceptionally_long_cinephile_handle', avatar: avatar('Maya') },
        timestamp: '2m',
        content: 'I came for the spectacle, but stayed for the tiny, ordinary moments. The way this film finds something extraordinary in everyday kindness completely floored me. Every scene feels like a conversation with someone you know.\n\nThere is so much going on, yet the smallest gestures are what stayed with me. I keep thinking about how the performances make even the quiet scenes feel enormous. That final conversation has not left my mind. I would love to hear which moment everyone else keeps coming back to. Would you watch it again immediately, or give it some time to settle first?',
        movie: { title: 'Everything Everywhere All at Once', year: 2022, rating: 4, poster: 'https://image.tmdb.org/t/p/w500/w3LxiVYdWWRvEVdn5RYq6jIqkb1.jpg', backdrop: 'https://image.tmdb.org/t/p/w1280/ss0Os3uWJfQAENILHZUdX8Tt1OC.jpg' },
        stats: { comments: 0, retweets: 0, likes: 0 },
    },
    {
        id: 'sample-dialog',
        user: { name: 'Sam', username: 'samwatches', avatar: avatar('Sam') },
        timestamp: 'now',
        content: 'Which film made you fall in love with going to the cinema? Mine was Jurassic Park. Nothing has quite matched that first watch.',
        stats: { comments: 8, retweets: 2, likes: 14 },
    },
];

function SamplePost({ sample }: { sample: typeof samples[number] }) {
    const [isLiked, setIsLiked] = useState(false);
    const [isReposted, setIsReposted] = useState(false);
    const notify = (message: string) => document.getElementById('fixture-status')!.textContent = message;
    return <FeedPost
        {...sample}
        variant="home"
        isLiked={isLiked}
        isRetweeted={isReposted}
        stats={{ ...sample.stats, likes: sample.stats.likes + Number(isLiked), retweets: sample.stats.retweets + Number(isReposted) }}
        onLike={() => new Promise<void>(resolve => window.setTimeout(() => { setIsLiked(value => !value); resolve(); }, 400))}
        onRetweet={value => setIsReposted(value)}
        onComment={() => notify(`Reply to ${sample.user.name}`)}
        onUserClick={() => notify(`Profile: ${sample.user.username}`)}
        onMovieClick={() => notify(`Movie: ${sample.movie?.title}`)}
        onClick={() => notify(`Discussion: ${sample.id}`)}
    />;
}

function Preview() {
    const [query, setQuery] = useState('');
    const liveTrending = new URLSearchParams(window.location.search).has('live-trending');
    const [stageMovies, setStageMovies] = useState<CarouselMovie[]>(liveTrending ? [] : trending);
    const [stageLoading, setStageLoading] = useState(liveTrending);
    useEffect(() => {
        if (!liveTrending) return;
        const controller = new AbortController();
        fetchTrendingMovies(controller.signal).then(setStageMovies).catch(() => undefined).finally(() => {
            if (!controller.signal.aborted) setStageLoading(false);
        });
        return () => controller.abort();
    }, [liveTrending]);
    const skeleton = new URLSearchParams(window.location.search).has('loading');
    const showVerdicts = new URLSearchParams(window.location.search).has('verdicts');
    const previewSamples = showVerdicts ? [1, 2, 3, 4].map(rating => ({
        ...samples[0],
        id: `verdict-${rating}`,
        movie: { ...samples[0].movie!, rating },
    })) : samples;
    return <MemoryRouter initialEntries={['/home']}>
        <div className="app-shell filmee-home">
            <AppHeader compact searchPresentation="collapsible" searchQuery={query} setSearchQuery={setQuery} performSearch={event => event.preventDefault()} actionButton={<>
                <button type="button" className="home-header-action grid h-11 w-11 place-items-center rounded-md" aria-label="View upcoming releases"><CalendarDays className="h-5 w-5" /></button>
            </>} />
            <main className="home-layout mx-auto max-w-[74rem] pb-[var(--app-content-bottom)]">
                <HomeNowStage movies={stageMovies} isLoading={stageLoading} onExperienceClick={() => undefined} />
                <section aria-label="From your community" className="home-stream mx-auto max-w-[46rem]">
                    <div className="home-stream-heading">
                        <h2>From your community</h2>
                    </div>
                    {skeleton ? <FeedSkeleton /> : previewSamples.map(sample => <SamplePost key={sample.id} sample={sample} />)}
                </section>
            </main>
            <BottomNavigation />
            <output id="fixture-status" role="status" aria-live="polite" className="sr-only" />
        </div>
    </MemoryRouter>;
}

createRoot(document.getElementById('root')!).render(<Preview />);
