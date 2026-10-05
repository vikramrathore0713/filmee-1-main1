import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectUserRegion } from '../services/locationService';

afterEach(() => vi.unstubAllGlobals());

describe('optional location cache', () => {
    it('keeps the detected region when the browser cannot read or write its cache', async () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Blocked'); });
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Full'); });
        const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ country_code: 'IN' }) });
        vi.stubGlobal('fetch', request);

        await expect(detectUserRegion()).resolves.toBe('bollywood');
        expect(request).toHaveBeenCalledOnce();
    });

    it('continues to reuse an existing region preference without a request', async () => {
        localStorage.setItem('user_region_preference', 'bollywood');
        const request = vi.fn();
        vi.stubGlobal('fetch', request);

        await expect(detectUserRegion()).resolves.toBe('bollywood');
        expect(request).not.toHaveBeenCalled();
    });
});
