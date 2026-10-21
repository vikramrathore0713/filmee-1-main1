import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const landingMocks = vi.hoisted(() => ({
    user: null as null | { id: string },
    loading: false,
}));

vi.mock('../components/AuthProvider', () => ({
    useAuth: () => landingMocks,
}));

vi.mock('../components/LandingPosterRail', () => ({
    LandingPosterRail: () => <div aria-label="Movie showcase" />,
}));

vi.mock('../services/movieCatalogService', () => ({
    getInitialLandingMovieShowcase: () => [],
    getLandingMovieShowcase: () => Promise.resolve([]),
}));

import Landing from '../pages/Landing';

function renderLanding() {
    return render(
        <MemoryRouter initialEntries={['/']}>
            <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/home" element={<h1>Authenticated home destination</h1>} />
                <Route path="/signup" element={<h1>Direct signup destination</h1>} />
                <Route path="/welcome" element={<h1>Legacy welcome destination</h1>} />
                <Route path="/login" element={<h1>Sign in destination</h1>} />
            </Routes>
        </MemoryRouter>,
    );
}

describe('landing entry compatibility', () => {
    beforeEach(() => {
        landingMocks.user = null;
        landingMocks.loading = false;
    });

    it('sends the signed-out primary CTA directly to signup', async () => {
        const user = userEvent.setup();
        renderLanding();

        await user.click(await screen.findByRole('button', { name: 'Create account' }));

        expect(await screen.findByRole('heading', { name: 'Direct signup destination' })).toBeVisible();
        expect(screen.queryByRole('heading', { name: 'Legacy welcome destination' })).not.toBeInTheDocument();
    });

    it('sends an authenticated launch directly to Home', async () => {
        landingMocks.user = { id: 'member-7' };

        renderLanding();

        expect(await screen.findByRole('heading', { name: 'Authenticated home destination' })).toBeVisible();
        expect(screen.queryByRole('button', { name: 'Create account' })).not.toBeInTheDocument();
    });
});
