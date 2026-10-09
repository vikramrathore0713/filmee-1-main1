import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '../../../components/AuthProvider';
import { NetworkProvider } from '../../../components/NetworkProvider';
import { ReviewDetail } from '../../../components/ReviewDetail';
import { TweetDetail } from '../../../components/TweetDetail';
import Notifications from '../../../pages/Notifications';
import { mockDb } from '../../../mockDb';
import type { Dialog, Review } from '../../../types';
import '../../../src/index.css';

const type = new URLSearchParams(location.search).get('type') || 'review';
const review = {
    id: 'shared-post', movieId: '1', movieTitle: 'The Conjuring: Last Rites', movieYear: 2025,
    moviePoster: '', rating: 3, ratingMode: 'stars',
    userId: 'harry', userDisplayName: 'Harry Ghai', userUsername: 'iamharryghai',
    userAvatar: '/filmee-mark.svg', text: 'It felt like an ending.', createdAt: '2026-10-09T11:29:00Z',
    likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
} as Review;
const isRepost = new URLSearchParams(location.search).has('repost');
const dialog = { ...review, id: isRepost ? 'repost-wrapper' : review.id, isRetweet: isRepost, originalId: isRepost ? review.id : undefined, user: 'Harry Ghai', username: 'iamharryghai' } as unknown as Dialog;
function App() {
    const [notifications, showNotifications] = useState(false);
    const [open, setOpen] = useState(true);
    const [unread, setUnread] = useState(0);
    useEffect(() => mockDb.subscribeToUnreadNotificationCount(mockDb.currentUser!.id, setUnread), []);
    return <>
        <nav className="flex gap-4 p-4">
            <span data-testid="unread-count">{unread} unread</span>
            <button onClick={() => { showNotifications(false); setOpen(true); }}>Thread</button>
            <button onClick={() => { showNotifications(true); setOpen(false); }}>Alerts</button>
        </nav>
        {notifications ? <Notifications /> : type === 'dialog'
            ? <TweetDetail tweet={dialog} isOpen={open} onClose={() => setOpen(false)} />
            : <ReviewDetail review={review} isOpen={open} onClose={() => setOpen(false)} presentation="page" />}
    </>;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><AuthProvider><NetworkProvider><App /></NetworkProvider></AuthProvider></BrowserRouter>);
