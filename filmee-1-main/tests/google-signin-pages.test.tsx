import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  google: vi.fn(), login: vi.fn(), register: vi.fn(), navigate: vi.fn(),
  predictDestination: vi.fn(), interestDestination: vi.fn(), confirmPredict: vi.fn(), confirmInterest: vi.fn(),
}));
vi.mock('react-router-dom', async original => ({
  ...await original<typeof import('react-router-dom')>(), useNavigate: () => mocks.navigate,
}));
vi.mock('../mockDb', () => ({ mockDb: {
  loginWithGoogle: mocks.google, login: mocks.login, register: mocks.register, isUsernameTaken: vi.fn(),
} }));
vi.mock('../services/movieCatalogService', () => ({ getCurrentMovieShowcase: async () => [] }));
vi.mock('../services/googleIdentityService', () => ({ loadGoogleIdentity: async () => {} }));
vi.mock('../utils/predictDraft', () => ({
  predictAuthDestination: mocks.predictDestination, confirmPredictAuthentication: mocks.confirmPredict, cancelPredictIntent: vi.fn(),
}));
vi.mock('../utils/interestIntent', () => ({
  interestAuthDestination: mocks.interestDestination, confirmInterestAuthentication: mocks.confirmInterest, cancelInterestIntent: vi.fn(),
}));

import Login from '../pages/Login';
import Signup from '../pages/Signup';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.predictDestination.mockReturnValue(null);
  mocks.interestDestination.mockReturnValue(null);
  mocks.google.mockResolvedValue({ id: 'google-member', signupProvider: 'google', googleProfileSetupCompleted: true });
});

describe.each([['login', Login], ['signup', Signup]] as const)('Google option on %s', (route, Page) => {
  const mount = (state?: unknown) => render(<MemoryRouter initialEntries={[{ pathname: `/${route}`, state }]}><Page /></MemoryRouter>);

  it('keeps the existing form and completes Google sign-in without requiring its fields', async () => {
    mount();
    expect(screen.getByLabelText(route === 'login' ? 'Email or username' : 'Email address')).toBeVisible();
    expect(screen.getByLabelText('Password', { exact: true })).toBeVisible();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' })));
    expect(mocks.google).toHaveBeenCalledTimes(1);
    expect(mocks.login).not.toHaveBeenCalled();
    expect(mocks.register).not.toHaveBeenCalled();
    expect(mocks.navigate).toHaveBeenCalledWith('/home', { replace: true });
    expect(mocks.confirmPredict).toHaveBeenCalledTimes(1);
    expect(mocks.confirmInterest).toHaveBeenCalledWith('google-member');
  });

  it('blocks both Google and password requests while pending, and allows retry after cancellation', async () => {
    let reject!: (reason: unknown) => void;
    mocks.google.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
    mount();
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    act(() => { fireEvent.click(google); fireEvent.click(google); fireEvent.submit(google.closest('form')!); });
    expect(mocks.google).toHaveBeenCalledTimes(1);
    expect(mocks.login).not.toHaveBeenCalled();
    expect(mocks.register).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Connecting to Google…' })).toBeDisabled();
    await act(async () => reject({ code: 'auth/popup-closed-by-user' }));
    expect(screen.getByRole('alert')).toHaveTextContent('cancelled');
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(mocks.confirmPredict).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' })));
    expect(mocks.google).toHaveBeenCalledTimes(2);
  });

  it.each([
    [{ from: '/review/123?comments=1' }, '/review/123?comments=1'],
    [{ returnTo: '/movie/456' }, '/movie/456'],
    [{ from: '//elsewhere.example' }, '/home'],
    [{ from: 'https://elsewhere.example' }, '/home'],
    [{ from: '/\\elsewhere.example' }, '/home'],
  ])('restores a safe destination from %j', async (state, destination) => {
    mount(state);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' })));
    expect(mocks.navigate).toHaveBeenCalledWith(destination, { replace: true });
  });

  it.each(['prediction', 'interest'])('preserves a pending %s destination', async intent => {
    const destination = intent === 'prediction' ? '/predict' : '/movie/123';
    (intent === 'prediction' ? mocks.predictDestination : mocks.interestDestination).mockReturnValue(destination);
    mount();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' })));
    expect(mocks.navigate).toHaveBeenCalledWith(destination, { replace: true });
    expect(mocks.confirmInterest).toHaveBeenCalledWith('google-member');
  });

  it.each([
    ['auth/popup-blocked', 'Allow popups'],
    ['auth/network-request-failed', 'Check your connection'],
    ['auth/account-exists-with-different-credential', 'existing sign-in method'],
    ['google/password-account', 'username or email and password'],
    ['google/profile-incomplete', 'Continue with Google again'],
    ['google/account-unavailable', 'could not open this account'],
    ['google/email-missing', 'Continue with Google again to review permissions'],
    ['google/email-permission-required', 'allow access to your email address'],
    ['google/account-email-missing', 'could not confirm your account’s email address'],
    ['google/email-unverified', 'Verify it with Google'],
    ['google/identity-incomplete', 'Google did not return your account details'],
  ])('offers recovery for %s', async (code, message) => {
    mocks.google.mockRejectedValueOnce({ code });
    mount();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' })));
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
  it.each([undefined, false])('routes incomplete Google profiles to setup without consuming pending actions (%s)', async googleProfileSetupCompleted => {
    mocks.google.mockResolvedValueOnce({ id: 'google-member', signupProvider: 'google', googleProfileSetupCompleted });
    mount({ from: '/movie/456?comments=1' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' })));
    expect(mocks.navigate).toHaveBeenCalledWith('/complete-profile', { replace: true, state: { returnTo: '/movie/456?comments=1' } });
    expect(mocks.confirmPredict).not.toHaveBeenCalled();
    expect(mocks.confirmInterest).not.toHaveBeenCalled();
  });

  it('shows account preparation progress after Google returns and allows retry on failure', async () => {
    let progress!: (stage: string) => void, fail!: (error: unknown) => void;
    mocks.google.mockImplementationOnce(callback => { progress = callback; return new Promise((_resolve, reject) => { fail = reject; }); });
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    act(() => progress('preparing-profile'));
    expect(screen.getByRole('button', { name: 'Preparing your profile…' })).toBeDisabled();
    act(() => progress('checking-session'));
    expect(screen.getByRole('button', { name: 'Opening Filmee…' })).toBeDisabled();
    await act(async () => fail({ code: 'auth/network-request-failed' }));
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
  });

});
