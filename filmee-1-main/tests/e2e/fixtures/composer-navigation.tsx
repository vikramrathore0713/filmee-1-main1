import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, useNavigate, useLocation } from 'react-router-dom';
import { ComposeDialog } from '../../../components/ComposeDialog';
import Compose from '../../../pages/Compose';
import { installVisualViewportCssVariableSync } from '../../../utils/visualViewport';
import '../../../src/index.css';

localStorage.setItem('cachedUser', JSON.stringify({ id: 'writer' }));
document.documentElement.classList.add('dark');
document.documentElement.style.setProperty('--safe-area-top', '59px');
document.documentElement.style.setProperty('--safe-area-bottom', '34px');
installVisualViewportCssVariableSync();
const base = '/tests/e2e/fixtures/composer-navigation.html';
function Feed() {
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState('');
    return <main style={{ minHeight: '220vh', background: 'var(--background)' }}>
        <div style={{ paddingTop: '600px' }}>
            <input aria-label="Feed draft" value={draft} onChange={event => setDraft(event.target.value)} />
            <button onClick={() => setOpen(true)}>Open Create overlay</button>
            <button onClick={() => navigate(`${base}?screen=compose`)}>Open Create route</button>
        </div>
        <ComposeDialog isOpen={open} onClose={() => setOpen(false)} onSubmit={() => undefined} />
    </main>;
}
function CurrentScreen() {
    const location = useLocation();
    return new URLSearchParams(location.search).get('screen') === 'compose' ? <Compose /> : <Feed />;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><CurrentScreen /></BrowserRouter>);
