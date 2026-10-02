import { describe, expect, it } from 'vitest';
import {
    buildDcpSummary,
    deriveBookingRecommendation,
    formatTheatricalWeekRange,
    getTheatricalWeek,
} from '../services/experienceService';
import type { VerifiedWeeklyPresentation } from '../types/experience';

const presentation = (overrides: Partial<VerifiedWeeklyPresentation>): VerifiedWeeklyPresentation => ({
    audioFormats: ['Dolby 5.1'],
    source: { name: 'Verified source', verifiedAt: '2026-10-02' },
    ...overrides,
});

describe('weekly Experience guide', () => {
    it('uses the Friday-to-Thursday theatrical week dynamically', () => {
        expect(getTheatricalWeek(new Date(2026, 9, 2))).toEqual({ weekStart: '2026-10-02', weekEnd: '2026-10-08' });
        expect(getTheatricalWeek(new Date(2026, 9, 8))).toEqual({ weekStart: '2026-10-02', weekEnd: '2026-10-08' });
        expect(formatTheatricalWeekRange('2026-10-02', '2026-10-08')).toBe('OCT 2 — OCT 8');
    });

    it('translates an Atmos DCP into recognizable booking guidance without claiming Dolby Cinema', () => {
        expect(deriveBookingRecommendation(presentation({ audioFormats: ['Dolby 5.1', 'Dolby 7.1 Atmos'] }))).toEqual({
            label: 'Dolby Atmos',
            instruction: 'Look for “Dolby Atmos” when choosing a showing.',
        });
    });

    it('uses Standard 2D when verified data has no ticket-facing premium format', () => {
        expect(deriveBookingRecommendation(presentation({ resolution: '4K', aspectRatio: 'Scope' })).label).toBe('Standard 2D');
    });

    it('summarizes the DCP while retaining the preferred verified audio option', () => {
        expect(buildDcpSummary(presentation({
            resolution: '4K',
            aspectRatio: 'Scope',
            audioFormats: ['Dolby 5.1', 'Dolby 7.1 Atmos'],
        }))).toBe('4K • Scope • Dolby 7.1 Atmos');
    });
});
