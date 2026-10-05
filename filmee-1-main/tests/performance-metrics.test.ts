import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackPwaEvent } from '../utils/performanceMetrics';
import { loadAnalytics } from '../src/firebase';

vi.mock('../src/firebase', () => ({ loadAnalytics: vi.fn().mockResolvedValue(null) }));
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('optional offline telemetry', () => {
    it('does not initialize network-backed analytics for offline lifecycle events', () => {
        vi.stubEnv('PROD', true);
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        trackPwaEvent('offline');
        expect(loadAnalytics).not.toHaveBeenCalled();
    });

    it('still uses the existing analytics path when connected', () => {
        vi.stubEnv('PROD', true);
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
        trackPwaEvent('online');
        expect(loadAnalytics).toHaveBeenCalledOnce();
    });
});
