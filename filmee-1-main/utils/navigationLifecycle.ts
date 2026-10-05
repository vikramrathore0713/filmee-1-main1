// Temporary diagnostic tooling. Initialized once by the JavaScript entry point,
// outside React. The separately gated PWA reload experiment affects this
// preview build only; no route, scroll, touch or worker behavior is changed.
declare const __FILMEE_NAV_DEBUG_PREVIEW__: boolean;
declare const __FILMEE_NAV_DEBUG_BUILD__: string;

const EVENTS_KEY = 'filmee-nav-debug';
const META_KEY = 'filmee-nav-debug-meta';
const ENABLED_KEY = 'filmee-nav-debug-enabled';
const eventNames = ['popstate', 'pageshow', 'pagehide', 'beforeunload', 'visibilitychange'] as const;
type Counters = Record<typeof eventNames[number], number>;
type Data = Record<string, any>;
type Diagnostic = {
    bootId: string; bootTime: number; build: string; enabled: boolean; probe: boolean;
    counters: Counters; lastPageShow: boolean | null; lastPageHide: boolean | null; listeners: Set<() => void>;
    cleanup: Array<() => void>; observedWorkers: WeakSet<ServiceWorkerRegistration>;
};
declare global { interface Window { __FILMEE_NAV_LIFECYCLE__?: Diagnostic } }
const zeros = (): Counters => ({ popstate: 0, pageshow: 0, pagehide: 0, beforeunload: 0, visibilitychange: 0 });

export function isPwaAutoReloadSuppressed() {
    return typeof __FILMEE_NAV_DEBUG_PREVIEW__ !== 'undefined' && __FILMEE_NAV_DEBUG_PREVIEW__;
}

// vite-plugin-pwa calls this instead of its default location.reload() after a
// waiting update starts controlling the page. Keep normal builds unchanged.
export function handlePwaAutomaticReload() {
    debugNavigationLifecycle('PWA_AUTO_RELOAD_REQUEST');
    if (isPwaAutoReloadSuppressed()) {
        console.warn('[PWA diagnostic] PWA attempted automatic reload after service worker controller change');
        debugNavigationLifecycle('PWA_RELOAD_ATTEMPT_BLOCKED', { source: 'vite-pwa:onNeedReload' });
        return;
    }
    debugNavigationLifecycle('LOCATION_RELOAD', { source: 'vite-pwa:onNeedReload' });
    window.location.reload();
}

function read<T>(key: string, fallback: T): T {
    try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Private/quota-restricted storage must not break navigation. */ }
}
// Review seeds may be large. Preserve routing identity while excluding body text
// and credentials from a local export. The overlay uses textContent, never HTML.
function safeState(value: any, depth = 0): any {
    if (value == null || typeof value !== 'object') return typeof value === 'string' ? value.slice(0, 500) : value;
    if (depth > 7) return '[nested]';
    if (Array.isArray(value)) return value.slice(0, 20).map(item => safeState(item, depth + 1));
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
        /password|token|credential|text|avatar/i.test(key) ? '[omitted]' : safeState(item, depth + 1)]));
}
function navigationTiming() {
    const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    return entry ? { type: entry.type, workerStart: entry.workerStart, fetchStart: entry.fetchStart,
        responseStart: entry.responseStart, responseEnd: entry.responseEnd,
        notRestoredReasons: safeState((entry as any).notRestoredReasons?.toJSON?.() ?? null) } : { type: 'unavailable', workerStart: null };
}
function workerState(worker?: ServiceWorker | null) {
    return worker ? { scriptURL: worker.scriptURL, state: worker.state } : null;
}

export function navigationLifecycleSnapshot(): Data | null {
    const debug = window.__FILMEE_NAV_LIFECYCLE__;
    if (!debug?.enabled) return null;
    const meta = read<Data>(META_KEY, {});
    return { bootId: debug.bootId, bootTime: debug.bootTime, build: debug.build, href: location.href,
        pathname: location.pathname, historyLength: history.length, historyState: safeState(history.state),
        scrollY: window.scrollY, scrollRestoration: history.scrollRestoration, documentScrollTop: document.scrollingElement?.scrollTop,
        reviewScrollTop: document.querySelector('.review-route-scroll')?.scrollTop ?? null,
        visibilityState: document.visibilityState, navigation: navigationTiming(),
        counters: { ...debug.counters }, totalCounters: meta.totalCounters ?? zeros(),
        pageshowPersisted: debug.lastPageShow, pagehidePersisted: debug.lastPageHide, beforeunloadProbe: debug.probe,
        pwaAutoReloadSuppressed: isPwaAutoReloadSuppressed(),
        controller: workerState(navigator.serviceWorker?.controller),
        standalone: (navigator as Navigator & { standalone?: boolean }).standalone === true
            || window.matchMedia?.('(display-mode: standalone)').matches === true };
}

export function debugNavigationLifecycle(event: string, data: Data = {}) {
    const debug = window.__FILMEE_NAV_LIFECYCLE__;
    if (!debug?.enabled) return;
    const counter = event.toLowerCase() as keyof Counters;
    const meta = read<Data>(META_KEY, {});
    const total = meta.totalCounters ?? zeros();
    if (eventNames.includes(counter)) { debug.counters[counter]++; total[counter]++; }
    meta.totalCounters = total;
    write(META_KEY, meta);
    const snapshot = navigationLifecycleSnapshot()!;
    const item = { event, time: Date.now(), ...snapshot, data: safeState(data) };
    // Read on every write so a BFCache-restored document appends to the journal
    // instead of overwriting events written by a newer document while it slept.
    const events = read<Data[]>(EVENTS_KEY, []);
    write(EVENTS_KEY, [...events, item].slice(-100));
    const boots = (meta.boots ?? []).filter((boot: Data) => boot.bootId !== debug.bootId);
    write(META_KEY, { ...meta, boots: [...boots, snapshot].slice(-6) });
    debug.listeners.forEach(listener => listener());
}

const beforeUnload = () => debugNavigationLifecycle('BEFOREUNLOAD', { diagnosticProbe: true });
export function setNavigationBeforeUnloadProbe(enabled: boolean) {
    const debug = window.__FILMEE_NAV_LIFECYCLE__;
    if (!debug?.enabled || debug.probe === enabled) return;
    debug.probe = enabled;
    if (enabled) window.addEventListener('beforeunload', beforeUnload);
    else window.removeEventListener('beforeunload', beforeUnload);
    debugNavigationLifecycle(enabled ? 'PROBE_ENABLED' : 'PROBE_REMOVED');
}

export function observeNavigationWorker(registration: ServiceWorkerRegistration) {
    const debug = window.__FILMEE_NAV_LIFECYCLE__;
    if (!debug?.enabled || debug.observedWorkers.has(registration)) return;
    debug.observedWorkers.add(registration);
    const describe = () => ({ scope: registration.scope, active: workerState(registration.active),
        installing: workerState(registration.installing), waiting: workerState(registration.waiting) });
    const observed = new WeakSet<ServiceWorker>();
    const watch = (worker: ServiceWorker | null) => {
        if (!worker || observed.has(worker)) return;
        observed.add(worker);
        const state = () => debugNavigationLifecycle('SW_STATECHANGE', { worker: workerState(worker), ...describe() });
        worker.addEventListener('statechange', state);
        debug.cleanup.push(() => worker.removeEventListener('statechange', state));
    };
    const update = () => { debugNavigationLifecycle('SW_UPDATEFOUND', describe()); watch(registration.installing); };
    registration.addEventListener('updatefound', update);
    debug.cleanup.push(() => registration.removeEventListener('updatefound', update));
    watch(registration.installing); watch(registration.waiting); watch(registration.active);
    debugNavigationLifecycle('SW_REGISTRATION', describe());
}

export function markNavigationComparison(mode: 'appBack' | 'edgeBack') {
    const snapshot = navigationLifecycleSnapshot();
    if (!snapshot) return;
    const meta = read<Data>(META_KEY, {});
    write(META_KEY, { ...meta, activeTrial: mode,
        trials: { ...meta.trials, [mode]: { before: { ...snapshot, capturedAt: Date.now() }, after: null } } });
    debugNavigationLifecycle('BEFORE_BACK', { mode });
}
export function captureNavigationAfter() {
    const meta = read<Data>(META_KEY, {});
    const mode = meta.activeTrial;
    if (!mode || !meta.trials?.[mode]) return;
    const before = meta.trials[mode].before;
    const after = navigationLifecycleSnapshot();
    if (!before || !after) return;
    const events = read<Data[]>(EVENTS_KEY, []).filter(item => item.time >= before.capturedAt);
    const sameBoot = before.bootId === after.bootId;
    const totals = after.totalCounters;
    const delta = Object.fromEntries(eventNames.map(name => [name, totals[name] - before.totalCounters[name]]));
    const result = { documentSurvived: sameBoot, bootIdChanged: !sameBoot,
        newBootAfterMark: !sameBoot && after.bootTime >= before.capturedAt,
        historyTraversalObserved: delta.popstate > 0 || !sameBoot && after.navigation.type === 'back_forward',
        navigationType: after.navigation.type,
        bfcacheRestored: events.some(item => item.bootId === after.bootId && item.event === 'PAGESHOW' && item.data?.persisted === true),
        pageshowPersisted: after.pageshowPersisted,
        pagehidePersisted: events.filter(item => item.event === 'PAGEHIDE').at(-1)?.data?.persisted ?? null,
        pwaAutoReloadAttempted: events.some(item => item.event === 'PWA_AUTO_RELOAD_REQUEST'),
        pwaAutoReloadSuppressed: events.some(item => item.event === 'PWA_RELOAD_ATTEMPT_BLOCKED'),
        locationReloadCallObserved: events.some(item => item.event === 'LOCATION_RELOAD'), counterChanges: delta };
    write(META_KEY, { ...meta, trials: { ...meta.trials, [mode]: { before, after, result } } });
    debugNavigationLifecycle('AFTER_BACK', { mode, result });
}

export function exportNavigationLifecycle() {
    const blob = new Blob([navigationLifecycleTrace()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = 'filmee-nav-debug.json'; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function navigationLifecycleTrace() {
    return JSON.stringify({ current: navigationLifecycleSnapshot(), meta: read(META_KEY, {}),
        events: read(EVENTS_KEY, []), notes: {
            beforeunload: 'Not observed unless Probe ON is selected. Baseline OFF avoids adding a BFCache-affecting listener.',
            historyState: 'Routing keys are retained; review text and credentials are omitted.',
            navigationType: 'Describes document initialization; it does not change on a same-document SPA Back.',
        } }, null, 2);
}

export async function copyNavigationLifecycleTrace() {
    const trace = navigationLifecycleTrace();
    try { await navigator.clipboard.writeText(trace); return true; } catch { /* Older iOS clipboard fallback. */ }
    const field = document.createElement('textarea'); field.value = trace; field.setAttribute('readonly', '');
    Object.assign(field.style, { position: 'fixed', top: '0', left: '0', opacity: '0' });
    document.body.append(field); field.focus({ preventScroll: true }); field.select();
    try { return document.execCommand('copy'); } catch { return false; } finally { field.remove(); }
}

export function clearNavigationLifecycleTrace() {
    const debug = window.__FILMEE_NAV_LIFECYCLE__;
    write(EVENTS_KEY, []); write(META_KEY, {});
    if (debug) debug.counters = zeros();
    debugNavigationLifecycle('TRACE_CLEARED');
}

function mountPanel(debug: Diagnostic) {
    const panel = document.createElement('aside');
    panel.id = 'filmee-navigation-debug'; panel.setAttribute('aria-label', 'Navigation lifecycle diagnostics');
    Object.assign(panel.style, { position: 'fixed', right: '8px', bottom: 'calc(env(safe-area-inset-bottom) + 84px)',
        width: 'auto', zIndex: '2147483647', background: '#171717', color: '#fff',
        border: '1px solid #777', borderRadius: '5px', padding: '6px', font: '10px/1.35 monospace',
        boxSizing: 'border-box', pointerEvents: 'auto' });
    const summary = document.createElement('button'); summary.type = 'button'; summary.textContent = 'NAV DEBUG';
    Object.assign(summary.style, { color: '#fff', background: '#333', border: '1px solid #777', borderRadius: '3px', padding: '4px 6px', font: 'inherit' });
    const content = document.createElement('div'); content.hidden = true;
    const values = document.createElement('pre'); values.dataset.navDebugValues = '';
    Object.assign(values.style, { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: '4px 0', maxHeight: '29svh', overflowY: 'auto' });
    const controls = document.createElement('div'); Object.assign(controls.style, { display: 'flex', flexWrap: 'wrap', gap: '3px' });
    const eventList = document.createElement('pre'); eventList.dataset.navDebugEvents = '';
    Object.assign(eventList.style, { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: '4px 0', maxHeight: '18svh', overflowY: 'auto' });
    const button = (label: string, action: () => void) => {
        const node = document.createElement('button'); node.type = 'button'; node.textContent = label;
        Object.assign(node.style, { color: '#fff', background: '#333', border: '1px solid #777', borderRadius: '3px', padding: '3px 5px', font: 'inherit' });
        node.addEventListener('click', action); controls.append(node); return node;
    };
    const copy = button('COPY TRACE', () => { void copyNavigationLifecycleTrace().then(copied => {
        copy.textContent = copied ? 'COPIED' : 'COPY FAILED — use Download';
        window.setTimeout(() => { copy.textContent = 'COPY TRACE'; }, 2500);
    }); });
    button('CLEAR TRACE', clearNavigationLifecycleTrace);
    button('Mark app Back', () => markNavigationComparison('appBack'));
    button('Mark edge Back', () => markNavigationComparison('edgeBack'));
    button('Capture after', captureNavigationAfter);
    button('Download', exportNavigationLifecycle);
    const probe = button('Probe OFF', () => setNavigationBeforeUnloadProbe(!debug.probe));
    button('Stop', () => {
        setNavigationBeforeUnloadProbe(false); debugNavigationLifecycle('DIAGNOSTICS_STOPPED');
        debug.enabled = false; write(ENABLED_KEY, false); debug.cleanup.splice(0).forEach(cleanup => cleanup()); panel.remove();
    });
    summary.addEventListener('click', () => {
        content.hidden = !content.hidden;
        panel.style.width = content.hidden ? 'auto' : 'min(296px, calc(100vw - 24px))';
    });
    content.append(values, eventList, controls); panel.append(summary, content); document.body.append(panel);
    const render = () => {
        const current = navigationLifecycleSnapshot(); if (!current) return;
        const meta = read<Data>(META_KEY, {}); const before = meta.trials?.[meta.activeTrial]?.before;
        probe.textContent = debug.probe ? 'Probe ON (beforeunload)' : 'Probe OFF';
        const events = read<Data[]>(EVENTS_KEY, []);
        const attempts = events.filter(item => item.event === 'PWA_RELOAD_ATTEMPT_BLOCKED').length;
        eventList.textContent = `EVENTS (${events.length}/100, oldest first)\n` + events.map(item =>
            `${new Date(item.time).toISOString()} ${item.event}\nBOOT ${item.bootId} | ${item.pathname} | y=${item.scrollY} | ${item.navigation?.type}\n${JSON.stringify(item.data)}`).join('\n');
        values.textContent = `PWA AUTO RELOAD ${current.pwaAutoReloadSuppressed ? 'DISABLED (diagnostic build)' : 'unchanged'} / ATTEMPTS ${attempts}\nBOOT ID ${current.bootId}\nBOOT TIME ${new Date(current.bootTime).toISOString()}\nBUILD ${current.build}\nNAV TYPE ${current.navigation.type}\nPATH ${current.pathname}\nHREF ${current.href}\nHISTORY LENGTH ${current.historyLength}\nHISTORY STATE ${JSON.stringify(current.historyState)}\nSCROLL Y ${current.scrollY} / REVIEW ${current.reviewScrollTop}\nSCROLL RESTORATION ${current.scrollRestoration}\nVISIBILITY ${current.visibilityState}\nCOUNTERS ${JSON.stringify(current.counters)}\nTOTALS ${JSON.stringify(current.totalCounters)}\nPAGESHOW persisted ${current.pageshowPersisted}\nPAGEHIDE persisted ${current.pagehidePersisted}\nSW ${current.controller?.scriptURL ?? 'none'}\nNAV workerStart ${current.navigation.workerStart}\nBEFOREUNLOAD PROBE ${debug.probe ? 'ON; may affect BFCache' : 'OFF (not observed)'}${before ? `\nTRIAL ${meta.activeTrial}\nBEFORE BOOT ${before.bootId}\nBOOT CHANGED ${before.bootId !== current.bootId}\nAFTER ${JSON.stringify(meta.trials[meta.activeTrial].result ?? 'capture pending')}` : ''}`;
    };
    let interval = window.setInterval(render, 250);
    const pause = () => { window.clearInterval(interval); };
    const resume = () => { pause(); interval = window.setInterval(render, 250); render(); };
    window.addEventListener('pagehide', pause); window.addEventListener('pageshow', resume);
    debug.listeners.add(render);
    debug.cleanup.push(() => { pause(); debug.listeners.delete(render); window.removeEventListener('pagehide', pause); window.removeEventListener('pageshow', resume); panel.remove(); });
    render();
}

export function initializeNavigationLifecycle() {
    if (window.__FILMEE_NAV_LIFECYCLE__) return window.__FILMEE_NAV_LIFECYCLE__;
    const option = new URLSearchParams(location.search).get('navDebug');
    if (option === '1' || option === '0') write(ENABLED_KEY, option === '1');
    const preview = isPwaAutoReloadSuppressed();
    const enabled = read<boolean>(ENABLED_KEY, preview);
    const debug: Diagnostic = { bootId: `${Date.now()}-${Math.random().toString(36).slice(2)}`, bootTime: Date.now(),
        build: typeof __FILMEE_NAV_DEBUG_BUILD__ === 'undefined' ? 'local' : __FILMEE_NAV_DEBUG_BUILD__,
        enabled, probe: false, counters: zeros(), lastPageShow: null, lastPageHide: null, listeners: new Set(), cleanup: [], observedWorkers: new WeakSet() };
    window.__FILMEE_NAV_LIFECYCLE__ = debug;
    if (!enabled) return debug;
    const listen = (target: EventTarget, type: string, listener: EventListener) => {
        target.addEventListener(type, listener); debug.cleanup.push(() => target.removeEventListener(type, listener));
    };
    debugNavigationLifecycle('APP_BOOT', { readyState: document.readyState, beforeunloadProbe: false });
    listen(window, 'load', () => debugNavigationLifecycle('LOAD'));
    listen(window, 'pageshow', event => { debug.lastPageShow = (event as PageTransitionEvent).persisted;
        debugNavigationLifecycle('PAGESHOW', { persisted: debug.lastPageShow }); });
    listen(window, 'pagehide', event => { debug.lastPageHide = (event as PageTransitionEvent).persisted;
        debugNavigationLifecycle('PAGEHIDE', { persisted: debug.lastPageHide });
        setNavigationBeforeUnloadProbe(false); });
    listen(window, 'popstate', event => debugNavigationLifecycle('POPSTATE', { state: (event as PopStateEvent).state, trusted: event.isTrusted }));
    listen(document, 'visibilitychange', () => debugNavigationLifecycle('VISIBILITYCHANGE'));
    listen(window, 'filmee:pwa-event', event => debugNavigationLifecycle('PWA_EVENT', (event as CustomEvent).detail));
    if (navigator.serviceWorker) {
        listen(navigator.serviceWorker, 'controllerchange', () => debugNavigationLifecycle('SW_CONTROLLERCHANGE', { controller: workerState(navigator.serviceWorker.controller) }));
        listen(navigator.serviceWorker, 'message', event => debugNavigationLifecycle('SW_MESSAGE', { type: (event as MessageEvent).data?.type }));
        // Read existing registrations without registering/updating any worker.
        void navigator.serviceWorker.getRegistrations().then(registrations => registrations.forEach(observeNavigationWorker)).catch(() => {});
    }
    const start = () => mountPanel(debug);
    if (document.body) start(); else listen(document, 'DOMContentLoaded', start);
    return debug;
}
