/** Bound a read without allowing a departed consumer to cancel shared work. */
export function withDeadline<T>(work: Promise<T>, options: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<T> {
    const { signal, timeoutMs = 10_000 } = options;
    return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (complete: () => void) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            signal?.removeEventListener('abort', abort);
            complete();
        };
        const abort = () => finish(() => reject(new DOMException('Aborted', 'AbortError')));
        const timer = setTimeout(() => finish(() => reject(new DOMException('The request took too long. Please try again.', 'TimeoutError'))), timeoutMs);
        signal?.addEventListener('abort', abort, { once: true });
        if (signal?.aborted) abort();
        work.then(value => finish(() => resolve(value)), error => finish(() => reject(error)));
    });
}

/** The deadline covers response headers and the entire body, including parsing. */
export function fetchResource<T>(
    input: RequestInfo | URL, read: (response: Response) => Promise<T>,
    options: Omit<RequestInit, 'signal'> & { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<T> {
    const { signal, timeoutMs = 8_000, ...init } = options;
    if (signal?.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
    const controller = new AbortController();
    const work = fetch(input, { ...init, signal: controller.signal }).then(response => {
        if (!response.ok) throw new Error(`Request failed (${response.status})`);
        return read(response);
    });
    return withDeadline(work, { signal, timeoutMs }).finally(() => controller.abort());
}
