import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

const { detectUserRegion, getStoredNews } = vi.hoisted(() => ({ detectUserRegion: vi.fn(), getStoredNews: vi.fn() }));
vi.mock('../mockDb', () => ({ mockDb: { currentUser: { id: 'news-member' } } }));
vi.mock('../components/GlassHeader', () => ({ GlassHeader: () => null }));
vi.mock('../components/NewsDetailsModal', () => ({ NewsDetailsModal: () => null }));
vi.mock('../services/locationService', () => ({ detectUserRegion }));
vi.mock('../services/newsService', () => ({
  BOLLYWOOD_CACHE_KEY: 'bollywood', HOLLYWOOD_CACHE_KEY: 'hollywood',
  getStoredNews, isCacheStale: () => false,
  fetchNews: vi.fn(), fetchNewsSnapshot: vi.fn(), storeNews: vi.fn(),
}));

import NewsPage from '../pages/News';

let intersect: ((entries: Array<{ isIntersecting: boolean }>) => void) | undefined;

beforeEach(() => {
  intersect = undefined;
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: typeof intersect) { intersect = callback; }
    observe() {}
    disconnect() {}
  });
  detectUserRegion.mockReset().mockResolvedValue('hollywood');
  getStoredNews.mockImplementation((region: string) => ({
    timestamp: Date.now(),
    data: Array.from({ length: 35 }, (_, index) => ({
      id: `${region}-${index}`, title: `${region} story ${index + 1}`,
      summary: 'Cinema news', content: 'Cinema news', imageUrl: '',
      sourceName: 'Film News', sourceUrl: 'https://example.com/news',
      publishedAt: '2026-10-01T00:00:00Z', originalDate: new Date('2026-10-01'),
    })),
  }));
});

it('returns to the chosen news region and loaded story count without repeating region detection', async () => {
  const user = userEvent.setup();
  const first = render(<NewsPage />);
  await screen.findByText('hollywood story 15');
  await user.click(screen.getByRole('tab', { name: 'Indian cinema' }));
  await screen.findByText('bollywood story 15');
  act(() => intersect?.([{ isIntersecting: true }]));
  await screen.findByText('bollywood story 30');
  first.unmount();

  render(<NewsPage />);
  expect(screen.getByRole('tab', { name: 'Indian cinema' })).toHaveAttribute('aria-selected', 'true');
  await waitFor(() => expect(screen.getByText('bollywood story 30')).toBeVisible());
  expect(detectUserRegion).toHaveBeenCalledTimes(1);
});
