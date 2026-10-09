import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Login from '../pages/Login';
import { mockDb } from '../mockDb';

const { getCurrentMovieShowcaseMock, navigateMock } = vi.hoisted(() => ({
  getCurrentMovieShowcaseMock: vi.fn(),
  navigateMock: vi.fn(),
}));

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigateMock,
}));

vi.mock('../services/movieCatalogService', () => ({
  getCurrentMovieShowcase: getCurrentMovieShowcaseMock,
}));

vi.mock('../mockDb', () => ({
  mockDb: {
    login: vi.fn(),
    sendPasswordReset: vi.fn(),
  },
}));

describe('Login page', () => {
  beforeEach(() => {
    navigateMock.mockReset();
    vi.mocked(mockDb.login).mockReset();
    vi.mocked(mockDb.sendPasswordReset).mockReset();
    getCurrentMovieShowcaseMock.mockReset().mockResolvedValue([]);
  });

  it('acknowledges login immediately, prevents same-turn duplicates, and permits retry after failure', async () => {
    let reject!: (error: Error) => void;
    vi.mocked(mockDb.login).mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
    render(<MemoryRouter initialEntries={['/login']}><Login /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: 'avery' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password' } });
    const form = screen.getByRole('button', { name: 'Sign in' }).closest('form')!;
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(mockDb.login).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Signing in' })).toBeDisabled();
    await act(async () => reject(new Error('Connection lost')));
    expect(screen.getByLabelText('Email or username')).toHaveValue('avery');
    expect(screen.getByLabelText('Password')).toHaveValue('test-password');
    vi.mocked(mockDb.login).mockResolvedValueOnce(undefined);
    await act(async () => fireEvent.submit(form));
    expect(mockDb.login).toHaveBeenCalledTimes(2);
    expect(navigateMock).toHaveBeenCalledWith('/home', { replace: true });
  });

  it('sends one reset email while pending, then permits another attempt', async () => {
    let finish!: () => void;
    vi.mocked(mockDb.sendPasswordReset).mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));
    render(<MemoryRouter initialEntries={['/login']}><Login /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /forgot password/i }));
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'avery@example.test' } });
    const form = screen.getByRole('button', { name: 'Send reset link' }).closest('form')!;
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(mockDb.sendPasswordReset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Sending' })).toBeDisabled();
    await act(async () => finish());
    await act(async () => fireEvent.submit(form));
    expect(mockDb.sendPasswordReset).toHaveBeenCalledTimes(2);
  });

  it('keeps the Filmee identity prominent in the persistent sign-in masthead', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Login />
      </MemoryRouter>,
    );

    const masthead = screen.getByRole('banner', { name: 'Filmee sign-in' });
    expect(masthead).toHaveClass('auth-signin-masthead');
    expect(within(masthead).getByRole('img', { name: 'Filmee' })).toBeVisible();
    expect(within(masthead).getByText('SOCIAL CINEMA')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Sign in to Filmee.' })).toBeInTheDocument();
    expect(document.body).toHaveClass('auth-login-document');
    expect(document.querySelector('.auth-shell--login')).toBeInTheDocument();
    expect(document.querySelector('.auth-login-hero')).toBeInTheDocument();
    expect(document.querySelector('.auth-login-main')).toBeInTheDocument();
  });

  it('renders the existing first available dynamic backdrop with responsive sources', async () => {
    getCurrentMovieShowcaseMock.mockResolvedValue([
      { id: 1, poster: 'poster-only' },
      { id: 2, backdrop: 'https://image.tmdb.org/t/p/original/live-movie.jpg' },
      { id: 3, backdrop: 'https://image.tmdb.org/t/p/original/another-movie.jpg' },
    ]);
    const { container } = render(<MemoryRouter initialEntries={['/login']}><Login /></MemoryRouter>);
    await waitFor(() => expect(container.querySelector('.auth-login-artwork')).toHaveAttribute('src', 'https://image.tmdb.org/t/p/w1280/live-movie.jpg'));
    expect(container.querySelector('.auth-login-artwork')).toHaveAttribute('srcset', 'https://image.tmdb.org/t/p/w780/live-movie.jpg 780w, https://image.tmdb.org/t/p/w1280/live-movie.jpg 1280w');
    expect(getCurrentMovieShowcaseMock).toHaveBeenCalledExactlyOnceWith();
  });

  it('keeps sign-in usable when artwork is unavailable', async () => {
    getCurrentMovieShowcaseMock.mockRejectedValue(new Error('Artwork offline'));
    const { container } = render(<MemoryRouter initialEntries={['/login']}><Login /></MemoryRouter>);
    await act(async () => {});
    expect(container.querySelector('.auth-login-artwork')).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('preserves password-manager fields, focus and the entered value while toggling visibility', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={['/login']}><Login /></MemoryRouter>);
    const password = screen.getByLabelText('Password');
    await user.type(password, 'private-password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveFocus();
    expect(password).toHaveAttribute('type', 'text');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    expect(password).toHaveValue('private-password');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password).toHaveFocus();
    expect(password).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Email or username')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup');
  });

  it('preserves the requested authenticated destination and trims the identifier', async () => {
    vi.mocked(mockDb.login).mockResolvedValueOnce(undefined);
    render(<MemoryRouter initialEntries={[{ pathname: '/login', state: { from: '/review/123' } }]}><Login /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: '  avery  ' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password' } });
    await act(async () => fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form')!));
    expect(mockDb.login).toHaveBeenCalledExactlyOnceWith('avery', 'test-password');
    expect(navigateMock).toHaveBeenCalledWith('/review/123', { replace: true });
  });

  it('returns to the public landing route without leaving login in history', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Login />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Back to landing page' }));

    expect(navigateMock).toHaveBeenCalledWith('/', { replace: true });
  });
});
