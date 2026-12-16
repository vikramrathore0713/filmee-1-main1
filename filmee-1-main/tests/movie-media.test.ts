import { describe, expect, it } from 'vitest';
import { prepareTitleMedia } from '../utils/movieMedia';

const trailer = {
    name: 'Official Trailer', site: 'YouTube', key: 'ICA0FzFn1eE', type: 'Trailer',
    iso_639_1: 'hi', official: true, published_at: '2026-12-15T06:45:15.000Z',
};
const teaser = {
    ...trailer, name: 'Title Reveal [ENG SUB]', key: 'Uu2QK9Z9X5E',
    type: 'Teaser', iso_639_1: 'en', published_at: '2025-11-02T06:00:59.000Z',
};
const king = { status: 'Post Production', original_language: 'hi', backdrop_path: '/default.jpg' };
const added = (file_path: string, time: string) => ({action: 'added', time, value: {backdrop: {file_path}}});

describe('TMDB title media', () => {
    it('prioritizes the current original official trailer over the older teaser, duplicates and dubs', () => {
        const results = [
            teaser, { ...trailer, key: 'dub', iso_639_1: 'ta' },
            { ...trailer, key: 'old', published_at: teaser.published_at },
            { ...trailer, key: 'fan', official: false },
            { ...trailer, key: 'other', site: 'Vimeo' }, trailer, trailer,
        ];
        const data = prepareTitleMedia({ ...king, videos: { results } }, false);
        expect(data.videos.results.map(video => video.key)).toEqual([trailer.key, 'old', 'fan', teaser.key]);
        expect(results[0]).toBe(teaser);
    });

    it('orders only current artwork by addition date and preserves the canonical hero for released films', () => {
        const still = { iso_639_1: null, aspect_ratio: 1.78, width: 1920 };
        const backdrops = ['/default.jpg', '/new.jpg', '/newer.jpg', '/small.jpg'].map(file_path => ({...still,file_path}));
        backdrops[3].width = 500;
        const items = [
            added('/newer.jpg','2026-12-15 22:48:38 UTC'), added('/new.jpg','2026-12-15 08:50:00 UTC'),
            added('/small.jpg','2026-12-15 23:00:00 UTC'), added('/removed.jpg','2026-12-15 23:10:00 UTC'),
            {...added('/default.jpg','2026-12-15 23:59:00 UTC'), action:'updated'},
        ];
        const movie = { ...king, images:{backdrops}, changes:{changes:[{key:'images',items}]} };
        const result = prepareTitleMedia(movie,false);
        expect(result.images.backdrops.map(b=>b.file_path)).toEqual(['/small.jpg','/newer.jpg','/new.jpg','/default.jpg']);
        expect(result.backdrop_path).toBe('/newer.jpg');
        expect(result).not.toHaveProperty('changes');
        expect(prepareTitleMedia({...movie,status:'Released'},false).backdrop_path).toBe('/default.jpg');
        expect(prepareTitleMedia(movie,true).backdrop_path).toBe('/default.jpg');
    });

    it('retains the original still and available teaser when changes or trailers are missing', () => {
        const result = prepareTitleMedia({...king,videos:{results:[teaser]}},false);
        expect(result.backdrop_path).toBe(king.backdrop_path);
        expect(result.videos.results).toEqual([teaser]);
    });
});
