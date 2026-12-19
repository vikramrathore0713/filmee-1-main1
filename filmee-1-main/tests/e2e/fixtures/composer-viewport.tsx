import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ComposeDialog } from '../../../components/ComposeDialog';
import { ConversationComposer } from '../../../components/ConversationComposer';
import Review from '../../../pages/Review';
import { draftStore } from '../../../utils/draftStore';
import { installVisualViewportCssVariableSync } from '../../../utils/visualViewport';
import { getTextareaCaretRect } from '../../../utils/textareaCaret';
import type { ConversationTarget } from '../../../types';
import '../../../src/index.css';

const mode = new URLSearchParams(location.search).get('mode');
const theme = new URLSearchParams(location.search).get('theme') || 'dark';
const movie = { id: 'viewport-film', title: 'The Last Horizon', year: 2026, poster: '', media_type: 'movie' as const };
localStorage.setItem('cachedUser', JSON.stringify({ id: 'writer' }));
document.documentElement.classList.add(theme);
document.documentElement.style.setProperty('--safe-area-top', '59px');
document.documentElement.style.setProperty('--safe-area-bottom', '34px');
installVisualViewportCssVariableSync();
function ReplyFixture() {
    const [open, setOpen] = useState(false);
    const target: ConversationTarget = {
        contentType: 'dialog', contentId: 'viewport-post', parentCommentId: 'viewport-comment',
        author: { userId: 'author', username: 'filmfan', displayName: 'Film fan', avatar: '/filmee-mark.svg' },
        excerpt: 'A scene worth discussing. The character work stayed with me.',
        createdAt: '2026-10-11T12:00:00Z',
    };
    return <>
        <main aria-label="Background feed">
            {Array.from({ length: 20 }, (_, index) => <article className="h-40 border-b border-primary bg-background p-6" key={index}>
                <h2>Home community post {index + 1}</h2>
                <button className="min-h-11 px-3" onClick={() => setOpen(true)}>Reply to comment {index + 1}</button>
            </article>)}
        </main>
        <ConversationComposer isOpen={open} target={target} onClose={() => setOpen(false)} />
    </>;
}
(window as any).__replyCaret = () => {
    const textarea = document.querySelector('textarea')!;
    const caret = getTextareaCaretRect(textarea);
    return { top: caret.top, bottom: caret.bottom, focused: document.activeElement === textarea,
        unobscured: document.elementFromPoint(caret.left, caret.top + caret.height / 2) === textarea };
};
if (mode === 'compose-review') {
    draftStore.write('compose:new', {
        composeKind: 'review', text: '', movieTags: [], reviewMovie: movie,
        reviewMovieQuery: '', reviewRating: 0, reviewText: '', reviewIsSpoiler: false,
    });
}
createRoot(document.getElementById('root')!).render(
    <MemoryRouter initialEntries={[{ pathname: '/review', state: { movie } }]}>
        {mode === 'reply' ? <ReplyFixture /> : mode === 'review-page' ? <Review /> :
            <ComposeDialog isOpen manageModalHistory={false} onClose={() => undefined} onSubmit={() => undefined} />}
    </MemoryRouter>,
);
