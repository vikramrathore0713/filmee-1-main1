import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { NetworkProvider } from '../../../components/NetworkProvider';
import { ThemeProvider } from '../../../components/ThemeContext';
import { PwaProvider } from '../../../components/PwaProvider';
import { ReviewRouteStack } from '../../../components/ReviewRouteStack';
import { useReviewNavigation } from '../../../components/ReviewNavigation';
import { RetainedRouteOutlet } from '../../../components/RetainedRouteOutlet';
import { HomeFeedPost } from '../../../components/HomeFeedPost';
import { TweetDetail } from '../../../components/TweetDetail';
import Profile from '../../../pages/Profile';
import ReviewDetailPage from '../../../pages/ReviewDetailPage';
import { mockDb } from '../../../mockDb';
import type { Dialog, FeedItem } from '../../../types';
import '../../../src/index.css';

const collection = new URLSearchParams(location.search).get('type');

function Home() {
    const [items, setItems] = useState<FeedItem[]>([]);
    const [dialog, setDialog] = useState<Dialog | null>(null);
    useEffect(() => {
        const subscribe = collection === 'dialog' ? mockDb.subscribeToDialogs.bind(mockDb) : mockDb.subscribeToReviews.bind(mockDb);
        return subscribe(posts => setItems(posts.filter(post => !post.isRetweet).map(post => ({
            id: post.id, type: collection === 'dialog' ? 'dialog' : 'review_real', payload: post,
        } as FeedItem))));
    }, []);
    return <>
        {items.map(item => <HomeFeedPost key={item.id} item={item} viewerId={mockDb.currentUser?.id}
            viewerUsername={mockDb.currentUser?.username} reviewCount={1}
            onAction={action => { if (action.type === 'openDialog') setDialog(action.post); }} />)}
        <TweetDetail isOpen={!!dialog} tweet={dialog} onClose={() => setDialog(null)} />
    </>;
}

function TestNavigation() {
    const navigate = useNavigate();
    const reviewNavigation = useReviewNavigation();
    return <nav aria-label="Test navigation" hidden={reviewNavigation?.active}
        style={{ position: 'sticky', top: 0, zIndex: 900, background: 'var(--background)' }}>
        <button onClick={() => navigate('/home')}>Go to feed</button>
        <button onClick={() => navigate('/profile')}>Go to profile</button>
    </nav>;
}

function App() {
    return <ReviewRouteStack>{background => <>
        <TestNavigation />
        <Routes location={background}><Route element={<RetainedRouteOutlet />}>
            <Route path="/profile" element={<Profile />} />
            <Route path="/home" element={<Home />} />
            <Route path="/review/:reviewId" element={<ReviewDetailPage />} />
        </Route></Routes>
    </>}</ReviewRouteStack>;
}

// Tests replace mockDb with in-memory posts. No production data is read/written.
// Use real browser history because premium review navigation checks history keys.
window.history.replaceState(null, '', `/profile${location.search}`);
createRoot(document.getElementById('root')!).render(
    <NetworkProvider><ThemeProvider><PwaProvider><BrowserRouter><App /></BrowserRouter></PwaProvider></ThemeProvider></NetworkProvider>,
);
