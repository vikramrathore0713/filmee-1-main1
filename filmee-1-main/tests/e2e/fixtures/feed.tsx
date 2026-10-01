// Isolated component fixture: sample data and local callbacks, no social writes.
// This HTML is a Vite test entry, not a production route or build entry.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { CalendarDays, Projector } from 'lucide-react';
import { FeedPost } from '../../../components/FeedPost';
import { AppHeader } from '../../../components/AppHeader';
import { BottomNavigation } from '../../../components/BottomNavigation';
import { LiquidCarousel } from '../../../components/LiquidCarousel';
import { FeedSkeleton } from '../../../components/FeedSkeleton';
import { Button } from '../../../components/ui';
import '../../../src/index.css';

const avatar = (seed: string) => `https://api.dicebear.com/7.x/thumbs/svg?seed=${seed}`;
const trending = [
    {
        id: '27205',
        title: 'Inception',
        year: 2010,
        rating: 8.4,
        poster: 'https://image.tmdb.org/t/p/w500/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg',
        media_type: 'movie',
        filmeeReviewCount: 28,
    },
    {
        id: '157336',
        title: 'Interstellar',
        year: 2014,
        rating: 8.7,
        poster: 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',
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
        movie: { title: 'Avengers: Endgame', year: 2019, rating: 4, poster: 'https://image.tmdb.org/t/p/w500/or06FN3Dka5tukK1e9sl16pB3iy.jpg' },
        stats: { comments: 12, retweets: 4, likes: 38 },
    },
    {
        id: 'sample-short',
        user: { name: 'Avery Stone', username: 'avery', avatar: avatar('Avery') },
        timestamp: '1h',
        content: 'Peak cinema.',
        movie: { title: 'Interstellar', year: 2014, rating: 3, poster: 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg' },
        stats: { comments: 5, retweets: 0, likes: 18 },
        isRetweet: true,
        retweetedBy: 'Test',
    },
    {
        id: 'sample-long',
        user: { name: 'An exceptionally long cinephile display name', username: 'an_exceptionally_long_cinephile_handle', avatar: avatar('Maya') },
        timestamp: '2m',
        content: 'I came for the spectacle, but stayed for the tiny, ordinary moments. The way this film finds something extraordinary in everyday kindness completely floored me. Every scene feels like a conversation with someone you know.\n\nThere is so much going on, yet the smallest gestures are what stayed with me. I keep thinking about how the performances make even the quiet scenes feel enormous. That final conversation has not left my mind. I would love to hear which moment everyone else keeps coming back to. Would you watch it again immediately, or give it some time to settle first?',
        movie: { title: 'Everything Everywhere All at Once', year: 2022, rating: 4, poster: 'https://image.tmdb.org/t/p/w500/w3LxiVYdWWRvEVdn5RYq6jIqkb1.jpg' },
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
    const skeleton = new URLSearchParams(window.location.search).has('loading');
    return <MemoryRouter initialEntries={['/home']}>
        <div className="app-shell">
            <AppHeader compact searchPresentation="collapsible" searchQuery={query} setSearchQuery={setQuery} performSearch={event => event.preventDefault()} actionButton={<>
                <Button size="icon" variant="ghost" className="home-header-action rounded-full" aria-label="Open Theatrical Experience"><Projector className="h-5 w-5" /></Button>
                <Button size="icon" variant="ghost" className="home-header-action rounded-full" aria-label="View upcoming releases"><CalendarDays className="h-5 w-5" /></Button>
            </>} />
            <main className="mx-auto max-w-[46rem] px-4 pb-[var(--app-content-bottom)] pt-4 sm:px-7 sm:pt-6">
                <section aria-label="Trending films" className="mb-4 sm:mb-5">
                    <LiquidCarousel movies={trending} showTrendingLabel />
                </section>
                <section aria-label="Latest activity" className="-mx-4 border-t border-border/60 sm:mx-0">
                    <div className="feed-section-heading flex min-h-11 items-center justify-between border-b border-border/60">
                        <h2 className="text-sm font-bold">Latest activity</h2>
                        <span className="text-xs text-muted-foreground">Reviews and Dialogs</span>
                    </div>
                    {skeleton ? <FeedSkeleton /> : samples.map(sample => <SamplePost key={sample.id} sample={sample} />)}
                </section>
            </main>
            <BottomNavigation />
            <output id="fixture-status" role="status" aria-live="polite" className="sr-only" />
        </div>
    </MemoryRouter>;
}

createRoot(document.getElementById('root')!).render(<Preview />);
