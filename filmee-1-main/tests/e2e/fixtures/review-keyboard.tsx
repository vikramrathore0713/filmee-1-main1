import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import Review from '../../../pages/Review';
import { ReviewDialog } from '../../../components/ReviewDialog';
import { installVisualViewportCssVariableSync } from '../../../utils/visualViewport';
import { getTextareaCaretRect } from '../../../utils/textareaCaret';
import '../../../src/index.css';

const movie = { id: 'keyboard-fixture', title: 'The Last Horizon', year: 2026, poster: '', media_type: 'movie' as const };
installVisualViewportCssVariableSync();
(window as any).__caretRect = () => {
    const textarea = document.querySelector('textarea')!;
    const caret = getTextareaCaretRect(textarea);
    return { top: caret.top, bottom: caret.bottom, scrollTop: textarea.scrollTop, selection: textarea.selectionEnd, focused: document.activeElement === textarea };
};
createRoot(document.getElementById('root')!).render(
    <MemoryRouter initialEntries={[{ pathname: '/review', state: { movie } }]}>
        {location.search.includes('dialog') ? <ReviewDialog isOpen movie={movie} onClose={() => {}} /> : <Review />}
    </MemoryRouter>,
);
