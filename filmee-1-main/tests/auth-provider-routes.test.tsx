import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authSessionMocks = vi.hoisted(() => ({
  getCachedUser: vi.fn(),
  subscribe: vi.fn(),
}));

vi.mock('../services/authSessionService', () => ({
  authSessionService: authSessionMocks,
}));

import { AuthenticatedRoute, AuthProvider } from '../components/AuthProvider';

function ProtectedScreen() {
  return (
    <div>
      Protected
      <Outlet />
    </div>
  );
}

function renderAt(path: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<h1>Public landing</h1>} />
          <Route path="/login" element={<h1>Sign in</h1>} />
          <Route element={<AuthenticatedRoute />}>
            <Route element={<ProtectedScreen />}>
              <Route path="/home" element={<div>Home</div>} />
              <Route path="/notifications" element={<div>Notifications</div>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe('signed-out route recovery', () => {
  beforeEach(() => {
    authSessionMocks.getCachedUser.mockReturnValue(null);
    authSessionMocks.subscribe.mockImplementation((callback: (user: null) => void) => {
      callback(null);
      return () => undefined;
    });
  });

  it('sends a legacy installed /home launch to the public landing page', async () => {
    renderAt('/home');

    expect(await screen.findByRole('heading', { name: 'Public landing' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('continues sending protected deep links to Sign in', async () => {
    renderAt('/notifications');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible();
  });
});
