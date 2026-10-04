import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from '../../../components/Layout';
import { NetworkProvider } from '../../../components/NetworkProvider';
import { ReviewRouteStack } from '../../../components/ReviewRouteStack';
import { HomeFeedPost } from '../../../components/HomeFeedPost';
import { ReviewCard } from '../../../components/ReviewCard';
import ReviewDetailPage from '../../../pages/ReviewDetailPage';
import type { Review } from '../../../types';
import '../../../src/index.css';

const review: Review = {
    id: 'continuity-review', movieId: '42', movieTitle: 'The Last Horizon', movieYear: 2026,
    moviePoster: '/filmee-mark.svg', userAvatar: '/filmee-mark.svg', rating: 4.5, ratingMode: 'stars',
    userId: 'writer', userDisplayName: 'Avery Stone', userUsername: 'avery',
    text: 'A quiet story with a final scene that stays with you.\n\nThe performances are extraordinary.',
    createdAt: '2026-10-04T00:00:00Z', likes: 12, likedBy: [], comments: 3, reposts: 2, repostedBy: [],
};

function Feed() {
    const [filter, setFilter] = useState('Following');
    const [saved, setSaved] = useState(false);
    const postCount = Number(new URLSearchParams(location.search).get('posts') ?? 1);
    useEffect(() => {
        const win = window as any;
        win.__feedMounts = (win.__feedMounts || 0) + 1;
        return () => { win.__feedUnmounts = (win.__feedUnmounts || 0) + 1; };
    }, []);
    return <main className="app-content-inset mx-auto max-w-3xl bg-background text-foreground" data-test-feed>
        <header className="sticky top-0 z-50 border-b border-border bg-background px-5 py-5">
            <h1>FILMEE · Home</h1>
            <button onClick={() => setFilter(filter === 'Following' ? 'For you' : 'Following')}>Filter: {filter}</button>
        </header>
        <div className="h-80 bg-card px-5 pt-12">Loaded Home content</div>
        <button className="min-h-11 px-5" onClick={() => setSaved(!saved)}>Saved: {saved ? 'yes' : 'no'}</button>
        {Array.from({ length: postCount }, (_, index) => {
            const post = postCount === 1 ? review : { ...review, id: `continuity-review-${index + 1}` };
            return <section key={post.id}>
                {new URLSearchParams(location.search).get('variant') === 'default'
                    ? <ReviewCard review={post} reviewCount={21} />
                    : <HomeFeedPost item={{ id: post.id, type: 'review_real', payload: post }} reviewCount={21}
                        viewerId="viewer" viewerUsername="viewer" onAction={() => {}} />}
            </section>;
        })}
        {Array.from({ length: 12 }, (_, index) => <section key={index} className="h-64 border-b border-border bg-card p-5">
            <img src="/filmee-mark.svg" alt={`Loaded film ${index}`} width="40" height="40" />
            <p>Already loaded post {index}</p>
        </section>)}
    </main>;
}

function Fixture() {
    return <NetworkProvider><BrowserRouter><ReviewRouteStack>{location => <Routes location={location}>
        <Route element={<Layout />}>
            <Route path="/review/:reviewId" element={<ReviewDetailPage />} />
            <Route path="*" element={<Feed />} />
        </Route>
    </Routes>}</ReviewRouteStack></BrowserRouter></NetworkProvider>;
}
document.documentElement.className = new URLSearchParams(location.search).get('theme') === 'light' ? '' : 'dark';
createRoot(document.getElementById('root')!).render(<Fixture />);
