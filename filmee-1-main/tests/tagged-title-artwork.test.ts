import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchTMDB } from '../services/tmdbService';
import { fetchTaggedTitleBackdrop } from '../services/taggedTitleArtwork';

vi.mock('../services/tmdbService', () => ({ fetchTMDB: vi.fn() }));

describe('tagged title backdrop recovery', () => {
    beforeEach(() => { vi.mocked(fetchTMDB).mockReset(); });

    it('prefers the primary landscape backdrop', async () => {
        vi.mocked(fetchTMDB).mockResolvedValue({ backdrop_path: '/primary.jpg', images: { backdrops: [{ file_path: '/gallery.jpg' }] } });
        expect(await fetchTaggedTitleBackdrop('42', 'movie')).toBe('https://image.tmdb.org/t/p/w1280/primary.jpg');
    });

    it('recovers a gallery landscape when the primary backdrop is missing', async () => {
        vi.mocked(fetchTMDB).mockResolvedValue({ backdrop_path: null, images: { backdrops: [
            { file_path: '/portrait.jpg', width: 600, height: 900 },
            { file_path: '/landscape.jpg', width: 1600, height: 900 },
        ] } });
        const controller = new AbortController();
        expect(await fetchTaggedTitleBackdrop('42', 'tv', controller.signal)).toBe('https://image.tmdb.org/t/p/w1280/landscape.jpg');
        expect(fetchTMDB).toHaveBeenCalledWith('/tv/42', { append_to_response: 'images' }, controller.signal);
    });

    it('leaves the poster fallback available when there is no backdrop', async () => {
        vi.mocked(fetchTMDB).mockResolvedValue({ images: { backdrops: [] } });
        expect(await fetchTaggedTitleBackdrop('42', 'movie')).toBeUndefined();
    });

    it('does not request catalogue data for non-TMDB placeholder IDs', async () => {
        expect(await fetchTaggedTitleBackdrop('fixture', 'movie')).toBeUndefined();
        expect(fetchTMDB).not.toHaveBeenCalled();
    });
});
