import { act, render, screen, waitFor } from '@testing-library/react';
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
    total_pages: 5,
    results: [{ id: Number(params.page), title: `${params.query} page ${params.page}`, media_type: 'movie', vote_average: 8 }],
  }));
});

it('retains additional result pages when returning to a search and separates different queries', async () => {
  const user = userEvent.setup();
  const first = mount();
  await screen.findByText('cinema page 3');
  await waitFor(() => expect(screen.getByText('3 results loaded')).toBeVisible());
  await user.click(screen.getByRole('button', { name: 'Load more results' }));
  await screen.findByText('cinema page 4');
  await waitFor(() => expect(screen.getByText('4 results loaded')).toBeVisible());
  first.unmount();

  const returned = mount();
  await waitFor(() => expect(screen.getByText('cinema page 4')).toBeVisible());
  expect(fetchTMDB).toHaveBeenCalledTimes(4);
  await user.click(screen.getByRole('button', { name: 'Load more results' }));
  await screen.findByText('cinema page 5');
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

it('ignores a slow old query after the user submits a different search', async () => {
  let resolveFirst!: (data: unknown) => void;
  fetchTMDB.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }));
  const user = userEvent.setup();
  mount('first');
  const input = screen.getByRole('searchbox', { name: 'Search films, series, and people' });
  await user.clear(input);
  await user.type(input, 'new query');
  await user.click(screen.getByRole('button', { name: 'Submit search' }));
  await screen.findByText('new query page 3');
  await act(async () => resolveFirst({ total_pages: 1, results: [{ id: 99, title: 'Stale result', media_type: 'movie' }] }));
  expect(screen.queryByText('Stale result')).not.toBeInTheDocument();
  expect(fetchTMDB.mock.calls[0][2].aborted).toBe(true);
  await waitFor(() => expect(screen.getByText('new query page 3')).toBeVisible());
});

it('keeps completed extra result pages and an unfinished query through reconnection', async () => {
  const user = userEvent.setup();
  mount('retained search');
  await screen.findByText('retained search page 3');
  await user.click(screen.getByRole('button', {name:'Load more results'}));
  const fourth = await screen.findByText('retained search page 4');
  const input = screen.getByRole('searchbox', {name:'Search films, series, and people'});
  await user.clear(input);
  await user.type(input, 'An unfinished next search');
  await act(async () => window.dispatchEvent(new Event('filmee:network-restored')));
  expect(fetchTMDB).toHaveBeenCalledTimes(4);
  expect(screen.getByText('retained search page 4')).toBe(fourth);
  expect(input).toHaveValue('An unfinished next search');
});

it('recovers a failed search in place after reconnection', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fetchTMDB.mockRejectedValueOnce(new Error('offline'));
  mount('recovered search');
  await screen.findByRole('alert');
  await act(async () => window.dispatchEvent(new Event('filmee:network-restored')));
  await screen.findByText('recovered search page 3');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(fetchTMDB).toHaveBeenCalledTimes(4);
});
