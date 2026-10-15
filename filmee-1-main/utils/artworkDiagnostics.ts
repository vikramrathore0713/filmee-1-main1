type ArtworkEvent = { time: string; route: 'filmee' | 'tmdb' | 'other'; result: 'loaded' | 'http' | 'network' | 'decode' | 'timeout' | 'size'; status?: number };
const events: ArtworkEvent[] = [];
export function recordArtworkDiagnostic(detail: Omit<ArtworkEvent, 'time'>) {
    events.push({ time: new Date().toISOString(), route: detail.route, result: detail.result, ...(detail.status === undefined ? {} : { status: detail.status }) });
    if (events.length > 100) events.shift();
}
export function readArtworkDiagnostics() {
    return { version: 1, online: navigator.onLine, serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller), events: events.map(event => ({ ...event })) };
}
if (typeof window !== 'undefined') Object.assign(window, { __filmeeArtworkDiagnostics: { read: readArtworkDiagnostics, clear: () => { events.length = 0; } } });
