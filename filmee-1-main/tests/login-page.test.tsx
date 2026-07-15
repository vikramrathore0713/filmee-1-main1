import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Login from '../pages/Login';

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
    getCurrentMovieShowcaseMock.mockResolvedValue([]);
  });

  it('keeps the Filmee identity prominent in the persistent sign-in masthead', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Login />
      </MemoryRouter>,
    );

    const masthead = screen.getByRole('banner', { name: 'Filmee sign-in' });
    expect(masthead).toHaveClass('fixed');
    expect(masthead).toHaveClass('auth-signin-masthead');
    expect(masthead.className).toContain('env(safe-area-inset-top)');
    expect(within(masthead).getByRole('img', { name: 'Filmee' })).toBeVisible();
    expect(within(masthead).getByText('Social cinema')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Sign in to Filmee.' })).toBeInTheDocument();
    expect(document.body).toHaveClass('auth-login-document');
    expect(document.querySelector('.auth-shell--login')).toBeInTheDocument();
    expect(document.querySelector('.auth-login-hero')).toBeInTheDocument();
    expect(document.querySelector('.auth-login-main')).toBeInTheDocument();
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
