import { describe, expect, it } from 'vitest';
import type { MoviePresentation } from '../types/experience';
import { buildFormatRecommendations, getScreeningCompatibilityReason } from '../utils/experienceRecommendations';

const presentation = (overrides: Partial<MoviePresentation>): MoviePresentation => ({
    id: 'movie_1',
    movieId: '1',
    ...overrides,
});

describe('theatrical experience recommendations', () => {
    it('makes IMAX 70mm primary only when that movie has a verified film release', () => {
        const recommendations = buildFormatRecommendations(presentation({
            imaxRelease: true,
            imax70mmRelease: true,
            imaxExpandedRatio: '1.43:1',
            dolbyCinemaRelease: true,
            dolbyVisionTheatrical: true,
        }));

        expect(recommendations.map((item) => item.format)).toEqual([
            'IMAX_70MM',
            'IMAX_GT_LASER',
            'DOLBY_CINEMA',
        ]);
        expect(recommendations[0].tier).toBe('Best Experience');
        expect(recommendations[0].details).toContain('15-perf 70mm film projection');
    });

    it('makes Dolby Cinema primary for a scope presentation without expanded IMAX facts', () => {
        const recommendations = buildFormatRecommendations(presentation({
            standardAspectRatio: '2.39:1',
            imaxRelease: true,
            dolbyCinemaRelease: true,
            dolbyVisionTheatrical: true,
            dolbyAtmosTheatrical: true,
        }));

        expect(recommendations).toHaveLength(1);
        expect(recommendations[0]).toMatchObject({ format: 'DOLBY_CINEMA', tier: 'Best Experience' });
        expect(recommendations[0].details).toEqual([
            'Dolby Vision theatrical master',
            'Dolby Atmos theatrical mix',
        ]);
    });

    it('recommends IMAX without inventing an exact ratio when expansion is officially verified', () => {
        const recommendations = buildFormatRecommendations(presentation({
            imaxRelease: true,
            filmedForImax: true,
            imaxExpandedPresentation: true,
        }));

        expect(recommendations).toHaveLength(1);
        expect(recommendations[0]).toMatchObject({
            format: 'IMAX',
            tier: 'Best Experience',
            summary: 'Verified expanded IMAX presentation',
        });
        expect(recommendations[0].details).toContain('Expanded IMAX image; exact ratio not claimed');
    });

    it('supports an official IMAX listing without treating it as a filmed-for-IMAX claim', () => {
        const recommendations = buildFormatRecommendations(presentation({
            imaxRelease: true,
            announcedFormats: ['IMAX'],
        }));

        expect(recommendations[0]).toMatchObject({ format: 'IMAX', tier: 'Best Experience' });
        expect(recommendations[0].summary).toBe('Verified IMAX release');
    });

    it('returns no recommendation when no presentation fact supports one', () => {
        expect(buildFormatRecommendations(presentation({ standardAspectRatio: '2.39:1' }))).toEqual([]);
    });

    it('distinguishes current screening format from theater capability', () => {
        const movie = presentation({ imax70mmRelease: true, imaxExpandedRatio: '1.43:1' });
        expect(getScreeningCompatibilityReason(movie, 'IMAX_70MM')).toMatch(/15\/70/);
        expect(getScreeningCompatibilityReason(movie, 'IMAX_LASER')).toBeUndefined();
    });
});
