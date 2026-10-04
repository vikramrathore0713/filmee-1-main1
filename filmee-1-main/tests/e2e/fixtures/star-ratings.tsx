import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ReviewComposerSurface } from '../../../components/ReviewComposerSurface';
import { ReviewCard } from '../../../components/ReviewCard';
import { GlassFeedCard } from '../../../components/GlassFeedCard';
import { ReviewDetail } from '../../../components/ReviewDetail';
import { createReviewShareImage } from '../../../utils/reviewShareCard';
import type { ReviewShareFormat } from '../../../utils/reviewShareCard';
import type { Review, ReviewRatingMode } from '../../../types';
import '../../../src/index.css';

const baseReview: Review = {
    id: 'stars-fixture', movieId: 'king', movieTitle: 'King', movieYear: 2026, moviePoster: '',
    userId: 'writer', userDisplayName: 'Film fan', userUsername: 'filmfan', rating: 3,
    text: 'A world worth getting lost in. The final scene stayed with me long after the credits.',
    createdAt: '2026-10-04T00:00:00Z', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
};
(window as any).__exportStars = async (rating: number, format: ReviewShareFormat) => {
    const blob = await createReviewShareImage({ review: { ...baseReview, rating, ratingMode: 'stars' }, format, url: location.origin });
    return await new Promise<string>(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(blob);
    });
};

function Fixture() {
    const [rating, setRating] = useState(0);
    const [ratingMode, setRatingMode] = useState<ReviewRatingMode>('reaction');
    const [text, setText] = useState(baseReview.text);
    const [review, setReview] = useState<Review | null>(null);
    const [theme, setTheme] = useState('dark');
    document.documentElement.className = theme;
    return <MemoryRouter>
        <main style={{ maxWidth: 760, margin: '0 auto', padding: 16 }}>
            <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>Switch theme</button>
            <ReviewComposerSurface movie={{ title: 'King', year: 2026 }} rating={rating} ratingMode={ratingMode}
                onRatingChange={(value, method = 'reaction') => { setRating(value); setRatingMode(method); }}
                text={text} onTextChange={setText} isSpoiler={false} onSpoilerChange={() => {}} avatarSrc="/filmee-mark.svg" displayName="Film fan" mode="dialog" />
            <button onClick={() => setReview({ ...baseReview, rating, ratingMode, text })} disabled={!rating}>Preview posted review</button>
            {review && <>
                <section aria-label="Home review"><GlassFeedCard variant="home" user={{ name: 'Film fan', username: 'filmfan', avatar: '/filmee-mark.svg' }}
                    content={text} timestamp="Just now" stats={{ likes: 0, retweets: 0, comments: 0 }}
                    movie={{ title: review.movieTitle, year: 2026, rating: review.rating, ratingMode: review.ratingMode, poster: '' }} shareReview={review} /></section>
                <section aria-label="Profile review"><ReviewCard review={review} /></section>
                <section aria-label="Full review"><ReviewDetail isOpen review={review} presentation="page" onClose={() => {}} /></section>
            </>}
        </main>
    </MemoryRouter>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
