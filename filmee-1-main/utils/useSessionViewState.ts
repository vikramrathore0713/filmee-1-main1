import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from 'react';

const storageKey = (key: string) => `filmee:view:${key}`;

export function hasSessionViewState(key: string) {
    try { return window.sessionStorage.getItem(storageKey(key)) !== null; }
    catch { return false; }
}

function readViewState<T>(key: string, initialValue: T, validate?: (value: unknown) => value is T): T {
    try {
        const saved = window.sessionStorage.getItem(storageKey(key));
        if (saved !== null) {
            const value: unknown = JSON.parse(saved);
            if (!validate || validate(value)) return value as T;
        }
    } catch { /* Storage may be disabled in a private browsing session. */ }
    return initialValue;
}

/** Remember view choices/public catalogue snapshots for this tab. Callers scope
 * keys by account and route identity; credentials/private data do not belong here. */
export function useSessionViewState<T>(
    key: string,
    initialValue: T,
    validate?: (value: unknown) => value is T,
): [T, Dispatch<SetStateAction<T>>] {
    const defaultsRef = useRef({ initialValue, validate });
    defaultsRef.current = { initialValue, validate };
    const [snapshot, setSnapshot] = useState(() => ({ key, value: readViewState(key, initialValue, validate) }));
    // A reused route component must read its next identity before painting,
    // without copying the previous profile/account's choices into that key.
    const value = snapshot.key === key ? snapshot.value : readViewState(key, initialValue, validate);
    if (snapshot.key !== key) setSnapshot({ key, value });

    const setValue = useCallback<Dispatch<SetStateAction<T>>>(update => {
        setSnapshot(previous => {
            const defaults = defaultsRef.current;
            const current = previous.key === key ? previous.value : readViewState(key, defaults.initialValue, defaults.validate);
            const next = typeof update === 'function' ? (update as (previous: T) => T)(current) : update;
            // Save immediately, including when the next action unmounts this
            // view. Navigation must not depend on a later passive effect.
            try { window.sessionStorage.setItem(storageKey(key), JSON.stringify(next)); }
            catch { /* Keep working in memory when session storage is full. */ }
            return { key, value: next };
        });
    }, [key]);

    return [value, setValue];
}
