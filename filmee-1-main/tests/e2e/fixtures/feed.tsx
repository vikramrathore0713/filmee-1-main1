// Isolated component fixture: sample data and local callbacks, no social writes.
// This HTML is a Vite test entry, not a production route or build entry.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { CinemaProjectorIcon } from '../../../components/CustomIcons';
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
    {
        id: '693134',
        title: 'Dune: Part Two',
        year: 2024,
        rating: 8.5,
        poster: 'https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg',
        backdrop: 'https://image.tmdb.org/t/p/w1280/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg',
        media_type: 'movie',
        filmeeReviewCount: 67,
    },
    {
        id: '466420',
        title: 'Killers of the Flower Moon',
        year: 2023,
        rating: 7.6,
        poster: 'https://image.tmdb.org/t/p/w500/dB6Krk806zeqd0YNp2ngQ9zXteH.jpg',
        backdrop: 'https://image.tmdb.org/t/p/w1280/1X7vow16X7CnCoexXh4H4F2yDJv.jpg',
        media_type: 'movie',
        filmeeReviewCount: 35,
    },
    {
        id: '872585',
        title: 'Oppenheimer',
        year: 2023,
        rating: 8.1,
        poster: 'https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg',
        backdrop: 'https://image.tmdb.org/t/p/w1280/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg',
        media_type: 'movie',
        filmeeReviewCount: 92,
    },
    {
        id: '666277',
        title: 'Past Lives',
        year: 2023,
        rating: 7.8,
        poster: 'https://image.tmdb.org/t/p/w500/k3waqVXSnvCZWfJYNtdamTgTtTA.jpg',
        backdrop: 'https://image.tmdb.org/t/p/w1280/rron9HAuS9s7zBF8iCX1tsafxUo.jpg',
        media_type: 'movie',
        filmeeReviewCount: 29,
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
        id: 'sample-dune',
        user: { name: 'Mina Patel', username: 'minawatches', avatar: avatar('Mina'), verificationBadge: 'silver' as const },
        timestamp: '2h',
        content: 'The scale is incredible, but it is the silence before each huge moment that gives the film its power. That final stretch felt almost mythic.',
        movie: { title: 'Dune: Part Two', year: 2024, rating: 4, poster: 'https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg', backdrop: 'https://image.tmdb.org/t/p/w1280/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg' },
        stats: { comments: 24, retweets: 11, likes: 126 },
    },
    {
        id: 'sample-past-lives',
        user: { name: 'Theo Kim', username: 'theokim', avatar: avatar('Theo') },
        timestamp: '3h',
        content: 'Quiet, exact, devastating. I cannot stop thinking about the walk back from the car.',
        movie: { title: 'Past Lives', year: 2023, rating: 3, poster: 'https://image.tmdb.org/t/p/w500/k3waqVXSnvCZWfJYNtdamTgTtTA.jpg', backdrop: 'https://image.tmdb.org/t/p/w1280/rron9HAuS9s7zBF8iCX1tsafxUo.jpg' },
        stats: { comments: 7, retweets: 3, likes: 64 },
    },
    {
        id: 'sample-perfect-days',
        user: { name: 'Nora Bell', username: 'norabell', avatar: avatar('Nora') },
        timestamp: '4h',
        content: 'A gentle reminder that attention can be its own kind of happiness. The cassette tapes, the trees, the tiny routines — all of it lands.',
        movie: { title: 'Perfect Days', year: 2023, rating: 4, poster: 'https://image.tmdb.org/t/p/w500/mjEk5Wwx6TYVqw29zSaUHclMIgp.jpg', backdrop: 'https://image.tmdb.org/t/p/w1280/t8Dsd2LQK5JQdFhB5tEJBgdLP5p.jpg' },
        stats: { comments: 18, retweets: 9, likes: 91 },
    },
    {
        id: 'sample-anatomy',
        user: { name: 'Jonas Reed', username: 'framesbyjonas', avatar: avatar('Jonas'), verificationBadge: 'bronze' as const },
        timestamp: '5h',
        content: 'Every new detail changes the shape of what you thought you knew. Sandra Hüller holds the entire room without ever asking for our approval.',
        movie: { title: 'Anatomy of a Fall', year: 2023, rating: 3, poster: 'https://image.tmdb.org/t/p/w500/kQs6keheMwCxJxrzV83VUwFtHkB.jpg', backdrop: 'https://image.tmdb.org/t/p/w1280/kszooR7v1TLFM4pzx6IkKq2jDAN.jpg' },
        stats: { comments: 31, retweets: 5, likes: 73 },
    },
    {
        id: 'sample-holdovers',
        user: { name: 'Eli Carter', username: 'elicarter', avatar: avatar('Eli') },
        timestamp: '7h',
        content: 'Warm without becoming sugary. It feels lived in, a little bruised, and completely sincere.',
        movie: { title: 'The Holdovers', year: 2023, rating: 3, poster: 'https://image.tmdb.org/t/p/w500/VHSzNBTwxV8vh7wylo7O9CLdac.jpg' },
        stats: { comments: 4, retweets: 1, likes: 42 },
    },
    {
        id: 'sample-aftersun',
        user: { name: 'Leila Morgan', username: 'leilain35mm', avatar: avatar('Leila'), verificationBadge: 'blue' as const },
        timestamp: '9h',
        content: 'It understands how memory protects us and betrays us at the same time. The ending did not hit me all at once; it kept arriving for days.',
        movie: { title: 'Aftersun', year: 2022, rating: 4, poster: 'https://image.tmdb.org/t/p/w500/evKz85EKouVbIr51zy5fOtpNRPg.jpg', backdrop: 'https://image.tmdb.org/t/p/w1280/6EbhXfJNwX9kx3thRNiAMUJ1gE.jpg' },
        stats: { comments: 16, retweets: 8, likes: 108 },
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
        id: 'sample-decision',
        user: { name: 'Cass Wu', username: 'casscuts', avatar: avatar('Cass') },
        timestamp: '12h',
        content: 'Romance staged like an investigation and an investigation filmed like a dream. The transitions alone deserve a second viewing.',
        movie: { title: 'Decision to Leave', year: 2022, rating: 4, poster: 'https://image.tmdb.org/t/p/w500/N0R6UHuE6M9bSO9iL5mwoZ5pXr.jpg', backdrop: 'https://image.tmdb.org/t/p/w1280/4jwRNcGqWi7czzmVJJDnCluX8P9.jpg' },
        stats: { comments: 13, retweets: 6, likes: 87 },
    },
    {
        id: 'sample-zone',
        user: { name: 'Owen Price', username: 'owenatmovies', avatar: avatar('Owen') },
        timestamp: '14h',
        content: 'Formally rigorous and deeply unsettling. The sound design forces you to confront everything the images refuse to show.',
        movie: { title: 'The Zone of Interest', year: 2023, rating: 3, poster: 'https://image.tmdb.org/t/p/w500/hUu9zyZmDd8VZegKi1iK1Vk0RYS.jpg', backdrop: 'https://image.tmdb.org/t/p/w1280/4MCKNAc6AbWjEsM2h9Xc29owo4z.jpg' },
        stats: { comments: 21, retweets: 12, likes: 99 },
    },
    {
        id: 'sample-substance',
        user: { name: 'Rae Simmons', username: 'raescreens', avatar: avatar('Rae') },
        timestamp: '18h',
        content: 'A fearless swing with images I may never get out of my head. Messy in places, but never timid.',
        movie: { title: 'The Substance', year: 2024, rating: 2, poster: 'https://image.tmdb.org/t/p/w500/lqoMzCcZYEFK729d6qzt349fB4o.jpg', backdrop: 'https://image.tmdb.org/t/p/w1280/7h6TqPB3ESmjuVbxCxAeB1c9OB1.jpg' },
        stats: { comments: 44, retweets: 17, likes: 152 },
    },
    {
        id: 'sample-asteroid',
        user: { name: 'Micah Cole', username: 'micahcole', avatar: avatar('Micah') },
        timestamp: '1d',
        content: 'Beautiful frames, distant people. I admired the construction more than I connected with it.',
        movie: { title: 'Asteroid City', year: 2023, rating: 2, poster: 'https://image.tmdb.org/t/p/w500/tcKBclNUdkas4Jis8RYYZnPdTij.jpg' },
        stats: { comments: 10, retweets: 2, likes: 35 },
    },
    {
        id: 'sample-dialog',
        user: { name: 'Sam', username: 'samwatches', avatar: avatar('Sam') },
        timestamp: 'now',
        content: 'Which film made you fall in love with going to the cinema? Mine was Jurassic Park. Nothing has quite matched that first watch.',
        movieTags: [{
            id: '329',
            title: 'Jurassic Park',
            tagName: 'jurassicpark',
            displayTitle: 'Jurassic Park (1993)',
            media_type: 'movie' as const,
            poster: 'https://image.tmdb.org/t/p/w500/b1xCNnyrPebIc7EWNZIa6jhb1Ww.jpg',
            year: '1993',
        }],
        stats: { comments: 8, retweets: 2, likes: 14 },
    },
    {
        id: 'sample-plain-dialog',
        user: { name: 'Nina', username: 'ninatalksfilm', avatar: avatar('Nina') },
        timestamp: 'now',
        content: 'What is the best opening scene you have ever seen?',
        stats: { comments: 5, retweets: 1, likes: 11 },
    },
];

function SamplePost({ sample }: { sample: typeof samples[number] }) {
    const [isLiked, setIsLiked] = useState(false);
    const [isReposted, setIsReposted] = useState(false);
    const notify = (message: string) => document.getElementById('fixture-status')!.textContent = message;
    return <FeedPost
        {...sample}
        variant={new URLSearchParams(window.location.search).has('default-feed') ? 'default' : 'home'}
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
    const showParagraphs = new URLSearchParams(window.location.search).has('paragraphs');
    const paragraphSamples = [
        {
            ...samples.find(sample => sample.id === 'sample-plain-dialog')!,
            content: 'SRK has so many iconic sequels he can release and get an easy 1000 cr even if it is mediocre movie but he decides to give us Original content every time.\n\nKING is one of that and if the content clicks then sky is the limit',
        },
        {
            ...samples.find(sample => sample.id === 'sample-dialog')!,
            content: `The first visit to a cinema can stay with you for years. There is nothing quite like seeing a story on a huge screen.\n\nJurassic Park (1993) is that film for @avery.\n\n${'The sounds, the colours, and the audience are part of the memory. '.repeat(12)}`,
        },
    ];
    const previewSamples = showVerdicts ? [1, 2, 3, 4].map(rating => ({
        ...samples[0],
        id: `verdict-${rating}`,
        movie: { ...samples[0].movie!, rating },
    })) : showParagraphs ? paragraphSamples : samples;
    return <MemoryRouter initialEntries={['/home']}>
        <div className="app-shell filmee-home">
            <AppHeader compact searchPresentation="collapsible" searchQuery={query} setSearchQuery={setQuery} performSearch={event => event.preventDefault()} searchLeadingAction={
                <button type="button" className="home-header-experience" data-home-tour-anchor="experience" aria-label="Open this week’s theatrical Experience guide"><CinemaProjectorIcon /></button>
            } actionButton={<>
                <button type="button" className="home-header-action grid h-11 w-11 place-items-center rounded-md" aria-label="View upcoming releases"><CalendarDays className="h-5 w-5" /></button>
            </>} />
            <main className="home-layout mx-auto max-w-[74rem] pb-[var(--app-content-bottom)]">
                <HomeNowStage movies={stageMovies} isLoading={stageLoading} />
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
