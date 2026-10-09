/** Reconnect only the affected live source, preserving already rendered posts. */
export function subscribeWithFeedRecovery<T>(
    subscribe: (next: (value: T) => void, fail: (error: Error) => void) => () => void,
    next: (value: T) => void,
    fail: (error: Error) => void,
    options: { initialTimeout?: number; retryDelays?: number[]; isReady?: (value: T) => boolean } = {},
) {
    const { initialTimeout = 12_000, retryDelays = [300, 900], isReady = () => true } = options;
    let active = true;
    let generation = 0;
    let retries = 0;
    let unsubscribe: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clearTimer = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; };
    const connect = () => {
        if (!active) return;
        const attempt = ++generation;
        const failed = (error: Error) => {
            if (!active || attempt !== generation) return;
            clearTimer();
            const code = (error as Error & { code?: string }).code?.replace(/^firestore\//, '');
            const permanent = ['permission-denied', 'unauthenticated', 'failed-precondition', 'invalid-argument'].includes(code ?? '');
            if (!permanent && navigator.onLine && retries < retryDelays.length) {
                generation += 1; // Reject callbacks from the connection we are replacing.
                unsubscribe?.(); unsubscribe = undefined;
                timer = setTimeout(connect, retryDelays[retries++]);
            } else {
                // A hydration failure or timeout need not terminate Firestore's
                // primary listener. Let a late healthy snapshot clear the error.
                fail(error);
            }
        };
        timer = setTimeout(() => failed(Object.assign(new Error('Feed snapshot timed out'), { code: 'deadline-exceeded' })), initialTimeout);
        try {
            const stop = subscribe(value => {
                if (!active || attempt !== generation) return;
                if (isReady(value)) clearTimer();
                next(value);
            }, failed);
            // Some sources deliver or fail synchronously when attaching.
            if (active && attempt === generation) unsubscribe = stop;
            else stop();
        } catch (error) {
            failed(error instanceof Error ? error : new Error(String(error)));
        }
    };
    connect();
    return () => { active = false; generation += 1; clearTimer(); unsubscribe?.(); };
}
