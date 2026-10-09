import { subscribeWithFeedRecovery } from './feedSubscription';

/** Refresh suspended iOS/PWA connections without clearing the last useful snapshot. */
export function subscribeWithSessionRecovery<T>(
    subscribe: (next: (value: T) => void, fail: (error: Error) => void) => () => void,
    next: (value: T) => void,
    fail: (error: Error) => void,
) {
    let active = true;
    let stop: (() => void) | undefined;
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
        if (!active) return;
        stop?.();
        stop = subscribeWithFeedRecovery(subscribe, next, fail);
    };
    // pageshow, online and visibilitychange can describe the same resume.
    const resume = () => {
        if (document.visibilityState === 'hidden' || resumeTimer !== undefined) return;
        resumeTimer = setTimeout(() => { resumeTimer = undefined; connect(); }, 0);
    };
    connect();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    window.addEventListener('online', resume);
    return () => {
        active = false;
        if (resumeTimer !== undefined) clearTimeout(resumeTimer);
        stop?.();
        document.removeEventListener('visibilitychange', resume);
        window.removeEventListener('pageshow', resume);
        window.removeEventListener('online', resume);
    };
}
