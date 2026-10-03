import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';

const { fetchTMDB, contextualSearch } = vi.hoisted(() => ({ fetchTMDB: vi.fn(), contextualSearch: vi.fn(async (_query: string, _options: { signal: AbortSignal }) => []) }));
vi.mock('../services/tmdbService', () => ({ fetchTMDB }));
vi.mock('../services/contextualTitleSearch', () => ({
  searchTitlesWithPersonContext: contextualSearch,
  mergeContextualTitleResults: (_context: unknown, results: unknown) => results,
}));
vi.mock('../mockDb', () => ({
  mockDb: { currentUser: { id: 'search-member' } },
  TMDB_IMAGE_BASE: 'https://image.tmdb.org/t/p/w500',
  TMDB_BACKDROP_BASE: 'https://image.tmdb.org/t/p/w1280',
}));

import SearchPage from '../pages/Search';

function mount(query = 'cinema') {
  return render(<MemoryRouter initialEntries={[`/search?q=${query}`]}><SearchPage /></MemoryRouter>);
}

beforeEach(() => {
  fetchTMDB.mockReset().mockImplementation(async (_endpoint, params) => ({
    total_pages: 3,
    results: [{ id: Number(params.page), title: `${params.query} page ${params.page}`, media_type: 'movie', vote_average: 8 }],
  }));
});

it('retains additional result pages when returning to a search and separates different queries', async () => {
  const user = userEvent.setup();
  const first = mount();
  await screen.findByText('cinema page 1');
  await user.click(screen.getByRole('button', { name: 'Load more results' }));
  await screen.findByText('cinema page 2');
  await waitFor(() => expect(screen.getByText('2 results loaded')).toBeVisible());
  first.unmount();

  const returned = mount();
  await waitFor(() => expect(screen.getByText('cinema page 1')).toBeVisible());
  await waitFor(() => expect(screen.getByText('cinema page 2')).toBeVisible());
  expect(fetchTMDB).toHaveBeenCalledTimes(2);
  await user.click(screen.getByRole('button', { name: 'Load more results' }));
  await screen.findByText('cinema page 3');
  returned.unmount();

  mount('another');
  expect(screen.queryByText('cinema page 2')).not.toBeInTheDocument();
  await screen.findByText('another page 1');
});


it('shows broad results while optional person discovery is still pending', async () => {
  contextualSearch.mockImplementationOnce(() => new Promise(() => {}));
  const view = mount('fast search');
  await screen.findByText('fast search page 1');
  expect(screen.queryByText('Searching...')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Load more results' })).toBeEnabled();
  view.unmount();
  expect(contextualSearch.mock.calls.at(-1)?.[1].signal.aborted).toBe(true);
});
