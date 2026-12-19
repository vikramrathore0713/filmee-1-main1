import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom';
import Review from '../../../pages/Review';
import { ReviewDialog } from '../../../components/ReviewDialog';
import { ReviewSaveStatus } from '../../../components/ReviewSaveStatus';
import '../../../src/index.css';
const mode = location.search.includes('dialog') ? 'dialog' : 'page';
const edit = location.search.includes('edit');
const movie = { id: 'test-movie', title: 'Ramayana', backdrop: '', poster: '', year: 2026, media_type: 'movie' as const };
const review = { id: 'review-1', movieId: movie.id, movieTitle: movie.title, moviePoster: '', movieYear: movie.year,
    mediaType: 'movie' as const, text: 'My published review', rating: 4, ratingMode: 'stars' as const,
    userId: 'writer', userDisplayName: 'Writer', userUsername: 'writer', createdAt: '2026-11-05T00:00:00Z',
    likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [], isSpoiler: false };
window.history.replaceState(null, '', '/home');
localStorage.setItem('cachedUser', JSON.stringify({ id: 'writer' }));
function Feed() {
    const [open, setOpen] = useState(false);
    const navigate = useNavigate();
    return <main><h1>Timeline</h1><button onClick={() => mode === 'dialog' ? setOpen(true)
        : navigate('/review', { state: { movie, reviewToEdit: edit ? review : undefined } })}>Write review</button>
        <ReviewDialog isOpen={open} movie={movie} existingReview={edit ? review : undefined} onClose={() => setOpen(false)} onReviewPosted={() => {}} />
    </main>;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><Routes>
    <Route path="/home" element={<Feed />} /><Route path="/review" element={<Review />} />
</Routes><ReviewSaveStatus /></BrowserRouter>);
