/** Optional browser caches must never prevent startup or a completed action. */
export function readLocalStorage(key: string): string | null {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

export function writeLocalStorage(key: string, value: string): void {
    try {
        localStorage.setItem(key, value);
    } catch {
        // The current session still works when storage is blocked or full.
    }
}

export function removeLocalStorage(key: string): void {
    try {
        localStorage.removeItem(key);
    } catch {
        // Firebase remains responsible for the actual authenticated session.
    }
}
