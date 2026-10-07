import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PublicEntryFooter } from '../components/PublicEntryFooter';

function renderFooter(pathname: string) {
  return render(
    <MemoryRouter initialEntries={[pathname]}>
      <PublicEntryFooter />
    </MemoryRouter>,
  );
}

describe('public entry footer placement', () => {
  it.each(['/', '/login'])(
    'keeps the legal controls on public entry route %s',
    (pathname) => {
      renderFooter(pathname);
      expect(screen.getByRole('contentinfo', { name: 'Legal information' })).toHaveClass('bg-transparent');
      expect(screen.getByRole('button', { name: 'Privacy Policy' })).toBeVisible();
      expect(screen.getByRole('button', { name: 'Terms of Service' })).toBeVisible();
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
    },
  );

  it.each(['/signup', '/reset-password', '/welcome', '/home', '/profile', '/review/review-1', '/movie/123'])(
    'does not append a viewport footer to app route %s',
    (pathname) => {
      renderFooter(pathname);
      expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    },
  );
});
