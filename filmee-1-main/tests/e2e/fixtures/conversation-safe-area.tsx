import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { TweetDetail } from '../../../components/TweetDetail';
import { ReviewDetail } from '../../../components/ReviewDetail';
import { RouteScrollRestoration } from '../../../components/RouteScrollRestoration';
import { installVisualViewportCssVariableSync } from '../../../utils/visualViewport';
import { getTextareaCaretRect } from '../../../utils/textareaCaret';
import type { Dialog, Review } from '../../../types';
import '../../../src/index.css';

// Exercise real modal layout, nested history and scroll locks with local data.
const options = location.search;
window.history.replaceState(null, '', '/home');
installVisualViewportCssVariableSync();
document.documentElement.style.setProperty('--safe-area-top', '59px');
document.documentElement.style.setProperty('--safe-area-bottom', '34px');
document.documentElement.classList.toggle('dark', !options.includes('light'));
const mode = options.includes('review') ? 'review' : 'dialog';
const date = '2026-10-03T00:00:00.000Z';
const tweet: Dialog = {
    id: 'conversation-post', userId: 'author', user: 'Film fan', username: 'filmfan',
    userAvatar: '/filmee-mark.svg', text: 'Has anyone watched the new film yet?', createdAt: date,
    likes: 1, likedBy: [], comments: 16, reposts: 0, repostedBy: [],
};
const review: Review = {
    id: 'conversation-review', movieId: '27205', movieTitle: 'Inception', movieYear: 2010,
    moviePoster: '', rating: 4, userId: 'author', userDisplayName: 'Film fan', userUsername: 'filmfan',
    userAvatar: '/filmee-mark.svg', text: 'A film I keep returning to.', createdAt: date,
    likes: 0, likedBy: [], comments: 16, reposts: 0, repostedBy: [],
};
(window as any).__caretRect = () => {
    const textarea = document.querySelector('textarea')!;
    const caret = getTextareaCaretRect(textarea);
    const hit = document.elementFromPoint(caret.left, caret.top + caret.height / 2);
    return { top: caret.top, bottom: caret.bottom, focused: document.activeElement === textarea,
        unobscured: hit === textarea };
};
function Feed() {
    const [open, setOpen] = useState(false);
    return <>
        <RouteScrollRestoration scope="conversation-fixture" />
        <h1>Home feed</h1>
        {Array.from({ length: 24 }, (_, i) => <article key={i} style={{ height: 220, padding: 24 }}>
            <h2>Community post {i + 1}</h2>
            <button onClick={() => setOpen(true)}>Open comments {i + 1}</button>
        </article>)}
        {mode === 'dialog'
            ? <TweetDetail isOpen={open} onClose={() => setOpen(false)} tweet={tweet} />
            : <ReviewDetail isOpen={open} onClose={() => setOpen(false)} review={review} />}
    </>;
}
// Production does not replay mount effects; avoid development-only modal
// sentinel push/pop replay when a detail first mounts already open.
createRoot(document.getElementById('root')!).render(<BrowserRouter><Feed /></BrowserRouter>);
