import { afterEach, describe, expect, it, vi } from 'vitest';
import { haptic, registerHapticDriver } from '../utils/haptics';

describe('semantic native haptics', () => {
    afterEach(() => { registerHapticDriver(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
    it('stays silent in browsers rather than using vibration', () => {
        const vibrate = vi.fn();
        vi.stubGlobal('navigator', { vibrate });
        haptic('selection'); haptic('lightImpact');
        expect(vibrate).not.toHaveBeenCalled();
    });
    it('maps all events to the native plugin and debounces double taps', async () => {
        let time = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => time);
        const nativePromise = vi.fn().mockResolvedValue(undefined);
        vi.stubGlobal('Capacitor', { isNativePlatform: () => true, isPluginAvailable: () => true, nativePromise });
        haptic('selection'); haptic('selection');
        await vi.waitFor(() => expect(nativePromise).toHaveBeenCalledTimes(3));
        time += 200; haptic('lightImpact');
        time += 200; haptic('mediumImpact');
        time += 200; haptic('success');
        time += 200; haptic('error');
        expect(nativePromise.mock.calls).toEqual([
            ['Haptics', 'selectionStart', {}], ['Haptics', 'selectionChanged', {}], ['Haptics', 'selectionEnd', {}],
            ['Haptics', 'impact', { style: 'LIGHT' }],
            ['Haptics', 'impact', { style: 'MEDIUM' }], ['Haptics', 'notification', { type: 'SUCCESS' }],
            ['Haptics', 'notification', { type: 'ERROR' }],
        ]);
    });
    it('silently handles unsupported or failed native feedback', async () => {
        registerHapticDriver(() => Promise.reject(new Error('unsupported')));
        haptic('lightImpact');
        await Promise.resolve();
        registerHapticDriver(() => { throw new Error('no actuator'); });
        expect(() => haptic('error')).not.toThrow();
    });
});
