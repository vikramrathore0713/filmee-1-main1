import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getMe: vi.fn(),
}));

vi.mock('../mockDb', () => ({
  mockDb: { getMe: mocks.getMe },
}));

vi.mock('../components/LandingPosterRail', () => ({
  LandingPosterRail: () => <div aria-label="Movie showcase" />,
}));

vi.mock('../services/movieCatalogService', () => ({
  getInitialMovieShowcase: () => [],
  getCurrentMovieShowcase: () => Promise.resolve([]),
}));

import Landing from '../pages/Landing';

function renderLanding() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/home" element={<h1>Member home</h1>} />
        <Route path="/profile" element={<h1>Member profile</h1>} />
        <Route path="/login" element={<h1>Sign in page</h1>} />
        <Route path="/signup" element={<h1>Create account page</h1>} />
        <Route path="/welcome" element={<h1>Create account page</h1>} />
        <Route path="/search" element={<h1>Public catalogue search</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('landing launch routing', () => {
  beforeEach(() => {
    mocks.getMe.mockResolvedValue(null);
  });

  it('sends an authenticated launch directly to Home', async () => {
    mocks.getMe.mockResolvedValue({ id: 'member-1' });

    renderLanding();

    expect(await screen.findByRole('heading', { name: 'Member home' })).toBeVisible();
  });

  it('retains the browser fast path to Home for authenticated members', async () => {
    mocks.getMe.mockResolvedValue({ id: 'member-1' });

    renderLanding();

    expect(await screen.findByRole('heading', { name: 'Member home' })).toBeVisible();
  });

  it('starts signed-out registration without an extra welcome decision', async () => {
    renderLanding();

    fireEvent.click(await screen.findByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('heading', { name: 'Create account page' })).toBeVisible();
  });

  it('shows public account actions to signed-out visitors', async () => {
    renderLanding();

    expect(await screen.findByRole('button', { name: 'Create account' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('lets signed-out visitors browse the catalogue without creating an account', async () => {
    renderLanding();

    fireEvent.click(await screen.findByRole('button', { name: 'Browse films before joining' }));
    expect(await screen.findByRole('heading', { name: 'Public catalogue search' })).toBeVisible();
  });

  it('does not reserve a second mobile viewport before the global data credits', async () => {
    const { container, unmount } = renderLanding();

    const heading = await screen.findByRole('heading', { name: 'Movies are better together.' });
    const main = heading.closest('main');
    const shell = container.querySelector('[data-landing-shell]');
    const secondaryShelf = container.querySelector('[data-landing-secondary]');
    const browseAction = screen.getByRole('button', { name: 'Browse films before joining' });

    expect(main).toHaveAttribute('aria-labelledby', 'landing-heading');
    expect(main?.className).not.toContain('min-h-[calc(100svh-4rem');
    expect(main?.className).not.toContain('lg:min-h-');
    expect(main?.className).toContain('pb-6');
    expect(shell?.className).toContain('min-h-0');
    expect(shell?.className).not.toContain('lg:min-h-');
    expect(secondaryShelf?.className).toContain('[@media(max-height:700px)]:hidden');
    expect(browseAction.className).toContain('hidden');
    expect(document.documentElement).toHaveClass('landing-document');
    expect(document.body).toHaveClass('landing-document');

    unmount();
    expect(document.documentElement).not.toHaveClass('landing-document');
    expect(document.body).not.toHaveClass('landing-document');
  });
});
