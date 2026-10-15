// Exercise the production sheet over a long feed without account/social writes.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ReviewShareSheet } from '../../../components/ReviewShareSheet';
import { installVisualViewportCssVariableSync } from '../../../utils/visualViewport';
import type { Review } from '../../../types';
import '../../../src/index.css';

installVisualViewportCssVariableSync();

const review: Review = {
    id: 'share-fixture', movieId: '27205', movieTitle: 'Inception', movieYear: 2010,
    moviePoster: new URLSearchParams(location.search).has('artwork') ? 'https://image.tmdb.org/t/p/w780/recovery-poster.jpg' : '',
    movieBackdrop: new URLSearchParams(location.search).has('artwork') ? 'https://image.tmdb.org/t/p/w1280/recovery-backdrop.jpg' : undefined, rating: 4, userId: 'fixture-author', userDisplayName: 'Film fan',
    userUsername: 'filmfan', text: new URLSearchParams(location.search).has('hundredWords')
        ? 'Every frame feels alive and the ending lands beautifully today. '.repeat(10).trim()
        : new URLSearchParams(location.search).has('long')
        ? 'A world worth getting lost in. Every performance feels sincere, and the final scene stays with me long after the credits. '.repeat(22)
        : 'A film I keep returning to.',
    createdAt: '2026-10-01T00:00:00.000Z', likes: 0, likedBy: [], comments: 0,
    reposts: 0, repostedBy: [],
};

function Fixture() {
    const [open, setOpen] = useState(false);
    return <>
        <main style={{ maxWidth: 600, margin: '0 auto' }}>
            {Array.from({ length: 14 }, (_, index) => <article key={index} style={{ minHeight: 320, padding: 24 }}>
                <h2>Review {index + 1}</h2>
                <p>{review.text}</p>
                <button type="button" onClick={() => setOpen(true)}>Share review {index + 1}</button>
            </article>)}
        </main>
        <ReviewShareSheet isOpen={open} onClose={() => setOpen(false)} review={review} isSpoilerRevealed />
    </>;
}

createRoot(document.getElementById('root')!).render(<Fixture />);
