import { describe, expect, it } from 'vitest';
import { beginReviewInteraction, markReviewStage, getReviewOpenMeasurements } from '../utils/reviewOpenPerformance';

describe('review interaction diagnostics', () => {
    it('namespaces the reserved navigationStart mark and measures the correct interaction', () => {
        const token = beginReviewInteraction('instrumented');
        markReviewStage('instrumented', 'navigationStart', token);
        markReviewStage('instrumented', 'reviewShellPaint', token);
        markReviewStage('instrumented', 'reviewInteractive', token);
        expect(performance.getEntriesByName('filmee:navigationStart').at(-1)?.entryType).toBe('mark');
        expect(performance.getEntriesByName('filmee:reviewOpenToShell').at(-1)?.duration).toBeGreaterThanOrEqual(0);
        expect(getReviewOpenMeasurements().find(item => item.id === token)?.stages.reviewInteractive).toBeDefined();
    });
    it('bounds repeated sessions and prevents obsolete completion from labeling a newer tap', () => {
        const old = beginReviewInteraction('repeat');
        const current = beginReviewInteraction('repeat');
        markReviewStage('repeat', 'navigationStart', current);
        markReviewStage('repeat', 'reviewDataUpdated', old);
        expect(getReviewOpenMeasurements().find(item => item.id === current)?.stages.reviewDataUpdated).toBeUndefined();
        for (let index = 0; index < 30; index++) beginReviewInteraction(`bounded-${index}`);
        expect(getReviewOpenMeasurements()).toHaveLength(24);
    });
});
