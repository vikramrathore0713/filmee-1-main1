import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { UpcomingReleasesDialog } from '../../../components/UpcomingReleasesDialog';
import '../../../src/index.css';

function CalendarPreview() {
    const [open, setOpen] = useState(true);
    const location = useLocation();
    return <>
        <button onClick={() => setOpen(true)}>Open calendar</button>
        <UpcomingReleasesDialog isOpen={open} onClose={() => setOpen(false)} />
        <output className="sr-only" aria-label="Current route">{location.pathname}</output>
    </>;
}

createRoot(document.getElementById('root')!).render(
    <MemoryRouter><CalendarPreview /></MemoryRouter>,
);
