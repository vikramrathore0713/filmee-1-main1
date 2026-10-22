import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authSessionMocks = vi.hoisted(() => ({
  getCachedUser: vi.fn(),
  subscribe: vi.fn(),
  retrySession: vi.fn(),
}));

vi.mock('../services/authSessionService', () => ({
  authSessionService: authSessionMocks,
}));

import { AuthenticatedRoute, AuthProvider, EmailVerificationBoundary } from '../components/AuthProvider';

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
        <EmailVerificationBoundary>
          <Routes>
            <Route path="/" element={<h1>Public landing</h1>} />
            <Route path="/login" element={<h1>Sign in</h1>} />
            <Route path="/signup" element={<h1>Create account</h1>} />
            <Route path="/complete-profile" element={<h1>Choose your profile</h1>} />
            <Route path="/verify-email" element={<h1>Verify your email</h1>} />
            <Route element={<AuthenticatedRoute />}>
              <Route element={<ProtectedScreen />}>
                <Route path="/home" element={<div>Home</div>} />
                <Route path="/notifications" element={<div>Notifications</div>} />
              </Route>
            </Route>
          </Routes>
        </EmailVerificationBoundary>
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
  it('never mounts the feed from a cached profile while Firebase is still restoring', () => {
    authSessionMocks.getCachedUser.mockReturnValue({
      id: 'returning-member',
      username: 'member',
    });
    let resolve!: (user: null) => void;
    authSessionMocks.subscribe.mockImplementation((callback) => {
      resolve = callback;
      return () => {};
    });
    renderAt('/home');
    expect(screen.queryByText('Home')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Checking your session');
    act(() => resolve(null));
    expect(screen.getByRole('heading', { name: 'Public landing' })).toBeVisible();
  });
  function controlled() {
    let publish!: (user: unknown, state: unknown) => void;
    authSessionMocks.subscribe.mockImplementation((callback) => {
      publish = callback;
      return () => {};
    });
    return (user: unknown, loading = false, error: string | null = null) =>
      act(() => publish(user, { loading, error }));
  }
  const member = {
    id: 'member',
    username: 'member',
    requiresEmailVerification: true,
    emailVerified: true,
  };
  it('renders a verified returning feed only after resolution and never redirects to verify', () => {
    const publish = controlled();
    renderAt('/home');
    expect(screen.queryByText('Home')).not.toBeInTheDocument();
    publish(member);
    expect(screen.getByText('Home')).toBeVisible();
    expect(screen.queryByText('Verify your email')).not.toBeInTheDocument();
  });
  it('waits on a direct verification URL before deciding a returning account is verified', () => {
    const publish = controlled();
    renderAt('/verify-email');
    expect(screen.queryByText('Verify your email')).not.toBeInTheDocument();
    publish(member);
    // Real VerifyEmail's redirect is covered by browser regressions; this
    // sentinel isolates the global boundary's pending behavior.
    expect(screen.getByText('Verify your email')).toBeVisible();
  });
  it('unmounts the old feed throughout account switching and verifies only the newly resolved user', () => {
    const publish = controlled();
    renderAt('/home');
    publish(member);
    publish(null, true);
    expect(screen.queryByText('Home')).not.toBeInTheDocument();
    expect(screen.queryByText('Verify your email')).not.toBeInTheDocument();
    publish({ ...member, id: 'new', emailVerified: false });
    expect(screen.getByText('Verify your email')).toBeVisible();
  });
  it('offers retry without guessing verification or navigating during network failure', () => {
    const publish = controlled();
    renderAt('/home');
    publish(null, false, 'session-unavailable');
    expect(screen.getByRole('alert')).toHaveTextContent('We couldn’t check your session');
    expect(screen.queryByText('Home')).not.toBeInTheDocument();
    expect(screen.queryByText('Verify your email')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(authSessionMocks.retrySession).toHaveBeenCalledOnce();
    publish(null, true);
    publish(member);
    expect(screen.getByText('Home')).toBeVisible();
  });
  it('keeps the active signup form mounted while account creation is resolving', () => {
    const publish = controlled();
    renderAt('/signup');
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeVisible();
    publish(null, true);
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeVisible();
    publish({ ...member, emailVerified: false });
    expect(screen.getByText('Verify your email')).toBeVisible();
  });
  it.each(['/', '/home', '/notifications'])('resumes existing Google profiles without completion metadata at %s', path => {
    const publish = controlled(); renderAt(path);
    publish({ ...member, signupProvider: 'google', isProfileSetup: true });
    expect(screen.getByText('Choose your profile')).toBeVisible();
    expect(screen.queryByText('Home')).not.toBeInTheDocument();
  });
  it('allows completed Google profiles into the app', () => {
    const publish = controlled(); renderAt('/home');
    publish({ ...member, signupProvider: 'google', googleProfileSetupCompleted: true });
    expect(screen.getByText('Home')).toBeVisible();
  });
  it.each([{ emailVerified: false }, { accountDeletionPending: true }])('keeps verification and deletion recovery ahead of Google profile setup', flags => {
    const publish = controlled(); renderAt('/complete-profile');
    publish({ ...member, signupProvider: 'google', ...flags });
    expect(screen.getByText('Verify your email')).toBeVisible();
    expect(screen.queryByText('Choose your profile')).not.toBeInTheDocument();
  });

});
