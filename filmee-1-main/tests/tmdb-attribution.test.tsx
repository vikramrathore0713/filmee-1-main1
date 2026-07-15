import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { TmdbAttribution } from '../components/TmdbAttribution';

function renderCredits(pathname: string) {
  return render(
    <MemoryRouter initialEntries={[pathname]}>
      <TmdbAttribution />
    </MemoryRouter>,
  );
}

describe('TMDB attribution placement', () => {
  it.each(['/', '/login', '/signup', '/reset-password'])(
    'keeps the compact credit on the public entry route %s',
    (pathname) => {
      const { container } = renderCredits(pathname);

      expect(screen.getByRole('contentinfo')).toHaveClass('tmdb-attribution');
      expect(screen.getByRole('contentinfo')).toHaveClass('bg-transparent');
      expect(container.querySelector('.tmdb-attribution__content')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Visit The Movie Database website' })).toBeVisible();
      expect(screen.getByText(/Filmee is not endorsed or certified by TMDB/i)).toBeVisible();
      expect(container.querySelector('img')).not.toBeInTheDocument();
    },
  );

  it.each(['/welcome', '/home', '/profile', '/review/review-1', '/movie/123'])(
    'does not append a second viewport footer to app route %s',
    (pathname) => {
      renderCredits(pathname);

      expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    },
  );
});
