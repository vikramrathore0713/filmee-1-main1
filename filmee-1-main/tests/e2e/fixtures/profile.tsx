import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProfilePage from '../../../pages/Profile';
import { ThemeProvider } from '../../../components/ThemeContext';
import { PwaProvider } from '../../../components/PwaProvider';
import '../../../src/index.css';

// The browser tests replace mockDb with local data and callbacks through routing.
// This fixture does not perform any real social writes.
const view = new URLSearchParams(location.search).get('view') || 'own';

createRoot(document.getElementById('root')!).render(
    <ThemeProvider>
        <PwaProvider>
            <MemoryRouter initialEntries={[view === 'own' ? '/profile' : '/profile/avery']}>
                <Routes>
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/profile/:username" element={<ProfilePage />} />
                    <Route path="/login" element={<h1>Sign in</h1>} />
                    <Route path="/signup" element={<h1>Join Filmee</h1>} />
                    <Route path="/" element={<h1>Filmee home</h1>} />
                </Routes>
            </MemoryRouter>
        </PwaProvider>
    </ThemeProvider>,
);
