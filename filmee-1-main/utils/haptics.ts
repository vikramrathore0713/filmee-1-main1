export type HapticEvent = 'selection' | 'lightImpact' | 'mediumImpact' | 'success' | 'error';
export type HapticDriver = (event: HapticEvent) => void | Promise<unknown>;

interface NativeHapticsBridge {
    isNativePlatform?: () => boolean;
    isPluginAvailable?: (plugin: string) => boolean;
    nativePromise?: (plugin: string, method: string, options: Record<string, string>) => Promise<unknown>;
}

let driver: HapticDriver | undefined;
let lastFeedback = -Infinity;
let lastEvent: HapticEvent | undefined;

/** Native hosts can supply their platform haptic driver (for example Expo Haptics).
 * Browsers/PWAs intentionally remain silent: Vibration API is not a tactile engine. */
export function registerHapticDriver(next?: HapticDriver) {
    driver = next;
    lastFeedback = -Infinity;
    lastEvent = undefined;
}

export function haptic(event: HapticEvent): void {
    const browser = typeof window === 'undefined' ? undefined : window;
    if ((typeof document !== 'undefined' && document.hidden)
        || browser?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const bridge = (browser as (Window & { Capacitor?: NativeHapticsBridge }) | undefined)?.Capacitor;
    const native = bridge?.isNativePlatform?.() && bridge.isPluginAvailable?.('Haptics') && bridge.nativePromise;
    if (!driver && !native) return;
    const now = performance.now();
    // Allow a result after an impact, but reject accidental repeated feedback.
    if (now - lastFeedback < 80 || (event === lastEvent && now - lastFeedback < 180)) return;
    lastFeedback = now;
    lastEvent = event;
    try {
        const options = event === 'success' || event === 'error'
                ? ['notification', { type: event === 'success' ? 'SUCCESS' : 'ERROR' }] as const
                : ['impact', { style: event === 'mediumImpact' ? 'MEDIUM' : 'LIGHT' }] as const;
        const result = driver ? driver(event) : event === 'selection'
            // iOS selectionChanged requires a prepared native selection generator.
            // Only selectionChanged emits feedback; start/end manage its lifecycle.
            ? bridge!.nativePromise!('Haptics', 'selectionStart', {})
                .then(() => bridge!.nativePromise!('Haptics', 'selectionChanged', {}))
                .finally(() => bridge!.nativePromise!('Haptics', 'selectionEnd', {}))
            : bridge!.nativePromise!('Haptics', options[0], options[1]);
        if (result) void Promise.resolve(result).catch(() => {});
    } catch { /* Optional native feedback cannot delay or fail an action. */ }
}
