import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  session: { user: null as any, loading: false }, save: vi.fn(), taken: vi.fn(), logout: vi.fn(), remove: vi.fn(),
  navigate: vi.fn(), confirmPredict: vi.fn(), confirmInterest: vi.fn(), predictDestination: vi.fn(), interestDestination: vi.fn(),
}));
vi.mock('react-router-dom', async original => ({ ...await original<typeof import('react-router-dom')>(), useNavigate: () => mocks.navigate }));
vi.mock('../components/AuthProvider', () => ({ useAuth: () => mocks.session, AuthLoadingScreen: () => <div>Restoring session</div> }));
vi.mock('../mockDb', () => ({ mockDb: { completeGoogleProfile: mocks.save, isUsernameTaken: mocks.taken, logout: mocks.logout, deleteAccount: mocks.remove } }));
vi.mock('../services/googleIdentityService', () => ({ loadGoogleIdentity: async () => {} }));
vi.mock('../components/ImageCropperModal', () => ({ ImageCropperModal: ({ onCropComplete }: any) => <button onClick={() => onCropComplete(new Blob(['cropped'], { type: 'image/jpeg' }))}>Use cropped photo</button> }));
vi.mock('../utils/predictDraft', () => ({ confirmPredictAuthentication: mocks.confirmPredict, predictAuthDestination: mocks.predictDestination }));
vi.mock('../utils/interestIntent', () => ({ confirmInterestAuthentication: mocks.confirmInterest, interestAuthDestination: mocks.interestDestination }));
import CompleteProfile from '../pages/CompleteProfile';
const member = { id: 'owner', displayName: 'Google Name', username: 'generated_123', profileImageUrl: 'google.jpg', signupProvider: 'google' };
const mount = (state?: unknown) => render(<MemoryRouter initialEntries={[{ pathname: '/complete-profile', state }]}><CompleteProfile /></MemoryRouter>);
beforeEach(() => {
  vi.clearAllMocks(); mocks.session = { user: { ...member }, loading: false };
  mocks.save.mockReset().mockResolvedValue({ ...member, googleProfileSetupCompleted: true });
  mocks.taken.mockReset().mockResolvedValue(false); mocks.logout.mockResolvedValue(undefined); mocks.remove.mockResolvedValue(undefined);
  mocks.predictDestination.mockReturnValue(null); mocks.interestDestination.mockReturnValue(null);
});
describe('Google profile setup screen', () => {
  it('prefills existing Google details and saves chosen names without a password or required photo', async () => {
    mount({ returnTo: '/movie/123?comments=1' });
    expect(screen.getByLabelText('Profile name')).toHaveValue('Google Name');
    expect(screen.getByLabelText('Username')).toHaveValue('generated_123');
    expect(document.querySelector('input[type=password]')).toBeNull();
    fireEvent.change(screen.getByLabelText('Profile name'), { target: { value: 'My Filmee Name' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue to Filmee' })));
    expect(mocks.save).toHaveBeenCalledWith({ displayName: 'My Filmee Name', username: 'generated_123', photo: undefined, removePhoto: false });
    expect(mocks.confirmPredict).toHaveBeenCalledOnce(); expect(mocks.confirmInterest).toHaveBeenCalledWith('owner');
    expect(mocks.navigate).toHaveBeenCalledWith('/movie/123?comments=1', { replace: true });
  });
  it('keeps choices and pending actions intact after a failed save and prevents duplicate submissions', async () => {
    let fail!: (reason: unknown) => void;
    mocks.save.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
    mount(); fireEvent.change(screen.getByLabelText('Profile name'), { target: { value: 'Keep this name' } });
    const button = screen.getByRole('button', { name: 'Continue to Filmee' });
    fireEvent.click(button); fireEvent.submit(button.closest('form')!);
    expect(mocks.save).toHaveBeenCalledOnce(); expect(mocks.confirmPredict).not.toHaveBeenCalled();
    await act(async () => fail(new Error('offline')));
    expect(screen.getByRole('alert')).toBeVisible(); expect(screen.getByLabelText('Profile name')).toHaveValue('Keep this name');
    expect(mocks.navigate).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue to Filmee' })));
    expect(mocks.save).toHaveBeenCalledTimes(2);
  });
  it('checks availability and blocks an already-used username', async () => {
    mocks.taken.mockResolvedValue(true); mount();
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: '@taken_user' } });
    await screen.findByText('That username is taken.');
    expect(mocks.taken).toHaveBeenCalledWith('taken_user');
    expect(screen.getByRole('button', { name: 'Continue to Filmee' })).toBeDisabled();
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it('allows removing the Google photo', async () => {
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue to Filmee' })));
    expect(mocks.save.mock.calls[0][0].removePhoto).toBe(true);
  });
  it('accepts a cropped custom photo', async () => {
    mount();
    fireEvent.change(screen.getByLabelText('Upload profile photo'), { target: { files: [new File(['image'], 'avatar.jpg', { type: 'image/jpeg' })] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Use cropped photo' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue to Filmee' })));
    expect(mocks.save.mock.calls[0][0].photo).toBeInstanceOf(Blob);
  });
  it.each(['prediction', 'interest'])('restores the pending %s destination after profile completion', async intent => {
    (intent === 'prediction' ? mocks.predictDestination : mocks.interestDestination).mockReturnValue('/box-office?draft=1');
    mount(); await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue to Filmee' })));
    expect(mocks.navigate).toHaveBeenCalledWith('/box-office?draft=1', { replace: true });
  });
  it.each(['//other.example', '/\\other.example', '/signup', '/complete-profile', '/reset-password'])('rejects an unsafe or circular destination: %s', async returnTo => {
    mount({ returnTo }); await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue to Filmee' })));
    expect(mocks.navigate).toHaveBeenCalledWith('/home', { replace: true });
  });
  it('lets a Google user delete before completing their profile without asking for a password', async () => {
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Delete account', exact: true }));
    expect(document.querySelector('input[type=password]')).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Confirm with Google' })));
    expect(mocks.remove).toHaveBeenCalledWith('', expect.any(Function));
    expect(mocks.navigate).toHaveBeenCalledWith('/', { replace: true });
  });
  it('allows signing out before setup', async () => {
    mount(); await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sign out' })));
    expect(mocks.logout).toHaveBeenCalledOnce(); expect(mocks.navigate).toHaveBeenCalledWith('/', { replace: true });
  });
  it('resumes completed setup after reload without another profile write', async () => {
    mocks.session.user.googleProfileSetupCompleted = true; mount({ from: '/notifications' });
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/notifications', { replace: true }));
    expect(mocks.save).not.toHaveBeenCalled(); expect(mocks.confirmInterest).toHaveBeenCalledWith('owner');
  });
  it.each(['delete', 'logout'])('waits for %s to finish instead of redirecting an outgoing session to Login', async action => {
    let finish!: () => void;
    (action === 'delete' ? mocks.remove : mocks.logout).mockImplementationOnce(() => {
      mocks.session.user = null;
      return new Promise<void>(resolve => { finish = resolve; });
    });
    mount();
    if (action === 'delete') {
      fireEvent.click(screen.getByRole('button', { name: 'Delete account', exact: true }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirm with Google' }));
    } else fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByText('Restoring session')).toBeVisible();
    expect(mocks.navigate).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(mocks.navigate).toHaveBeenCalledWith('/', { replace: true });
  });

  it('returns to the landing page when the public route cache remounts setup after sign-out', async () => {
    mocks.session.user = null;
    render(<MemoryRouter initialEntries={['/complete-profile']}><Routes>
      <Route path="/complete-profile" element={<CompleteProfile />} />
      <Route path="/" element={<h1>Filmee landing</h1>} />
      <Route path="/login" element={<h1>Password login</h1>} />
    </Routes></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Filmee landing' })).toBeVisible();
    expect(screen.queryByText('Password login')).not.toBeInTheDocument();
  });

});
