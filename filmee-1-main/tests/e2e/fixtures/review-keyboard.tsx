import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom';
import Review from '../../../pages/Review';
import { ReviewDialog } from '../../../components/ReviewDialog';
import { AuthProvider } from '../../../components/AuthProvider';
import { NetworkProvider } from '../../../components/NetworkProvider';
import { Layout } from '../../../components/Layout';
import { installVisualViewportCssVariableSync } from '../../../utils/visualViewport';
import { getTextareaCaretRect } from '../../../utils/textareaCaret';
import '../../../src/index.css';

const mode = location.search.includes('dialog') ? 'dialog' : 'page';
const edit = location.search.includes('edit');
const direct = location.search.includes('direct');
const movie = { id: 'keyboard-fixture', title: 'The Last Horizon', year: 2026, poster: '', media_type: 'movie' as const };
const existingReview = {
    id: 'published-review', movieId: movie.id, movieTitle: movie.title, movieYear: movie.year,
    moviePoster: '', mediaType: 'movie' as const, text: 'My published review.', rating: 3,
    isSpoiler: true, userId: 'writer', userDisplayName: 'Writer', userUsername: 'writer',
    createdAt: '2026-10-03T00:00:00Z', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
};
window.history.replaceState(direct ? { usr: { movie }, key: 'direct-review', idx: 0 } : null,
    '', direct ? '/review' : '/movie/keyboard-fixture');
installVisualViewportCssVariableSync();
(window as any).__caretRect = () => {
    const textarea = document.querySelector('textarea')!;
    const caret = getTextareaCaretRect(textarea);
    const hit = document.elementFromPoint(caret.left, caret.top + caret.height / 2);
    return { top: caret.top, bottom: caret.bottom, scrollTop: textarea.scrollTop, selection: textarea.selectionEnd,
        focused: document.activeElement === textarea, unobscured: hit === textarea };
};
function MoviePage() {
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    return <><h1>The Last Horizon details</h1>
        <button onClick={() => mode === 'page' ? navigate('/review', { state: { movie, reviewToEdit: edit ? existingReview : undefined } }) : setOpen(true)}>Write review</button>
        <ReviewDialog isOpen={open} movie={movie} onClose={() => setOpen(false)} onReviewPosted={() => {}} existingReview={edit ? existingReview : undefined} />
    </>;
}
createRoot(document.getElementById('root')!).render(
    <React.StrictMode><AuthProvider><NetworkProvider><BrowserRouter><Routes><Route element={<Layout />}>
        <Route path="/movie/keyboard-fixture" element={<MoviePage />} />
        <Route path="/review" element={<Review />} />
        <Route path="/home" element={<h1>Home feed</h1>} />
    </Route></Routes></BrowserRouter></NetworkProvider></AuthProvider></React.StrictMode>,
);
