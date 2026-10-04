import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ComposeDialog } from '../../../components/ComposeDialog';
import Review from '../../../pages/Review';
import { draftStore } from '../../../utils/draftStore';
import { installVisualViewportCssVariableSync } from '../../../utils/visualViewport';
import '../../../src/index.css';

const mode = new URLSearchParams(location.search).get('mode');
const movie = { id: 'viewport-film', title: 'The Last Horizon', year: 2026, poster: '', media_type: 'movie' as const };
localStorage.setItem('cachedUser', JSON.stringify({ id: 'writer' }));
document.documentElement.classList.add('dark');
document.documentElement.style.setProperty('--safe-area-top', '59px');
document.documentElement.style.setProperty('--safe-area-bottom', '34px');
installVisualViewportCssVariableSync();
if (mode === 'compose-review') {
    draftStore.write('compose:new', {
        composeKind: 'review', text: '', movieTags: [], reviewMovie: movie,
        reviewMovieQuery: '', reviewRating: 0, reviewText: '', reviewIsSpoiler: false,
    });
}
createRoot(document.getElementById('root')!).render(
    <MemoryRouter initialEntries={[{ pathname: '/review', state: { movie } }]}>
        {mode === 'review-page' ? <Review /> :
            <ComposeDialog isOpen manageModalHistory={false} onClose={() => undefined} onSubmit={() => undefined} />}
    </MemoryRouter>,
);
