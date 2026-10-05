// Temporary, explicitly opted-in diagnostics. No network upload or scroll correction.
const storageKey = 'filmee:scroll-debug';
const previousKey = 'filmee:scroll-debug:previous-document';
export const scrollDiagnosticsEnabled = (() => {
    if (typeof window === 'undefined') return false;
    try {
        const option = new URLSearchParams(location.search).get('scrollDebug');
        if (option === '0') sessionStorage.removeItem(storageKey);
        if (option === '1') sessionStorage.setItem(storageKey, '1');
        return option === '1' || sessionStorage.getItem(storageKey) === '1';
    } catch { return false; }
})();

type Detail = Record<string, unknown>;
const identities = new WeakMap<object, string>();
let nextIdentity = 0;
export function scrollDiagnosticIdentity(value: object | null | undefined) {
    if (!value) return null;
    let id = identities.get(value);
    if (!id) { id = `node-${++nextIdentity}`; identities.set(value, id); }
    return id;
}

const entries: Detail[] = [];
const tracked = new Map<Element, { role: string; connected: boolean }>();
let sequence = 0;
let previousFrame: Detail | undefined;
const documentId = typeof performance === 'undefined' ? 0 : performance.timeOrigin;
const bootId = `filmee-${documentId.toString(36)}`;
const state: Record<string, Detail> = {};
let reactRoute: Detail | undefined;

// Keep router metadata and intent, without copying full review text or credentials.
function historyStateForTrace(value: unknown, depth = 0): unknown {
    if (!value || typeof value !== 'object') return value;
    if (depth > 5) return '[nested state]';
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
        /password|token|credential|text|avatar/i.test(key) ? '[omitted]'
            : key === 'review' || key === 'reviewSeed' ? item && typeof item === 'object' ? { id: (item as {id?: string}).id } : item
                : historyStateForTrace(item, depth + 1)]));
}

type HistoryEntry = { href: string; pathname: string; key: string; index?: number; modal?: number };
const historyEntry = (): HistoryEntry => ({ href: location.href, pathname: location.pathname,
    key: history.state?.key ?? 'default', index: history.state?.idx, modal: history.state?.__filmeeModalLayer });
const observedHistory: HistoryEntry[] = [];
let observedHistoryIndex = -1;
const entryMatches = (a: HistoryEntry, b: HistoryEntry) => a.key === b.key && a.index === b.index && a.modal === b.modal && a.href === b.href;
let pendingHistoryCall: { method: string; delta?: number; time: number } | undefined;

function recordHistoryWrite(method: string, before: HistoryEntry) {
    const current = historyEntry();
    const duplicate = !current.modal && observedHistory.some(entry => !entry.modal && entry.href === current.href);
    if (method === 'pushState') {
        observedHistory.splice(observedHistoryIndex + 1);
        observedHistory.push(current);
        observedHistoryIndex = observedHistory.length - 1;
    } else if (observedHistoryIndex >= 0) observedHistory[observedHistoryIndex] = current;
    recordScrollDiagnostic('HISTORY_ENTRY_WRITE', { method, before, after: current, duplicate,
        routerMetadataRemoved: before.index !== undefined && current.index === undefined || before.key !== 'default' && current.key === 'default' });
}

function geometry(node: Element | null) {
    if (!node) return null;
    const element = node as HTMLElement;
    return { id: scrollDiagnosticIdentity(node), connected: node.isConnected, scrollTop: element.scrollTop,
        scrollHeight: element.scrollHeight, clientHeight: element.clientHeight, height: element.getBoundingClientRect().height };
}

function snapshot() {
    const rootStyle = getComputedStyle(document.documentElement);
    const bodyStyle = getComputedStyle(document.body);
    return {
        bootId, href: location.href, historyLength: history.length, historyState: historyStateForTrace(history.state), reactRoute,
        pathname: location.pathname, historyKey: history.state?.key ?? 'default', historyIndex: history.state?.idx,
        windowY: scrollY, documentScroller: geometry(document.scrollingElement), body: geometry(document.body),
        home: geometry(document.querySelector('.filmee-home')), feed: geometry(document.querySelector('.home-stream')),
        reviewScroller: geometry(document.querySelector('.review-route-scroll')),
        rootOverflow: document.documentElement.style.overflow, bodyOverflow: document.body.style.overflow,
        bodyPosition: document.body.style.position, bodyTop: document.body.style.top,
        rootComputedOverflowY: rootStyle.overflowY, bodyComputedOverflowY: bodyStyle.overflowY,
        rootComputedHeight: rootStyle.height, bodyComputedHeight: bodyStyle.height,
        scrollRestoration: history.scrollRestoration, activeElement: targetDetail(document.activeElement),
        viewportHeight: window.visualViewport?.height, viewportOffset: window.visualViewport?.offsetTop,
        renderedPosts: document.querySelectorAll('.home-stream [data-feed-card]').length,
        expandedReviewIds: Array.from(document.querySelectorAll('.home-stream [aria-expanded="true"]'))
            .map(node => node.closest('[data-scroll-post-id]')?.getAttribute('data-scroll-post-id')).filter(Boolean),
        reviewPhase: document.querySelector('[data-review-route-layer]')?.getAttribute('data-phase'),
    };
}

export function recordScrollDiagnostic(event: string, detail: Detail | (() => Detail) = {}) {
    if (!scrollDiagnosticsEnabled) return;
    entries.push({ seq: ++sequence, documentId, time: performance.now(), event, ...snapshot(),
        detail: typeof detail === 'function' ? detail() : detail });
    if (entries.length > 8000) entries.splice(0, entries.length - 8000);
}

export function recordScrollDiagnosticState(instance: string, values: Detail) {
    if (!scrollDiagnosticsEnabled) return;
    const before = state[instance];
    const changed = Object.keys(values).filter(key => !before || !Object.is(before[key], values[key]));
    if (changed.length) recordScrollDiagnostic('REACT_STATE_COMMIT', { instance, changed, before, after: values });
    state[instance] = values;
    if (instance.startsWith('ReactRouter:')) reactRoute = values;
}

export function trackScrollDiagnosticElement(node: HTMLElement, role: string) {
    if (!scrollDiagnosticsEnabled) return;
    node.dataset.scrollDebugId = scrollDiagnosticIdentity(node)!;
    if (!tracked.has(node)) {
        tracked.set(node, { role, connected: node.isConnected });
        recordScrollDiagnostic('SCROLLER_MOUNTED', { role, ...geometry(node), overflowY: getComputedStyle(node).overflowY });
    }
}

const stack = () => new Error().stack?.split('\n').slice(2, 10).join('\n');
function targetDetail(target: EventTarget | null) {
    const node = target instanceof Element ? target : null;
    return { id: scrollDiagnosticIdentity(node), tag: node?.tagName, post: node?.closest('[data-scroll-post-id]')?.getAttribute('data-scroll-post-id'),
        control: node?.closest('[aria-label]')?.getAttribute('aria-label') };
}

export function downloadScrollDiagnostics() {
    const blob = new Blob([JSON.stringify({ schemaVersion: 2, documentId, bootId, observedHistory, observedHistoryIndex, userAgent: navigator.userAgent,
        viewport: { width: innerWidth, height: innerHeight, pixelRatio: devicePixelRatio },
        standalone: (navigator as Navigator & {standalone?: boolean}).standalone,
        state, current: snapshot(), entries }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'filmee-scroll-trace.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

if (scrollDiagnosticsEnabled) {
    observedHistory.push(historyEntry()); observedHistoryIndex = 0;
    try {
        const saved = sessionStorage.getItem(previousKey);
        if (saved) entries.push({ event: 'PREVIOUS_DOCUMENT', trace: JSON.parse(saved) });
    } catch { /* Diagnostics must not change app behavior if storage is unavailable. */ }
    (window as Window & { __FILMEE_SCROLL_DEBUG__?: unknown }).__FILMEE_SCROLL_DEBUG__ = {
        entries, state, snapshot, observedHistory, bootId, download: downloadScrollDiagnostics,
        mark: (label: string) => recordScrollDiagnostic('USER_MARK', { label }),
    };

    function wrap(object: object, key: string, event: string) {
        const owner = object as Record<string, any>;
        const original = owner[key];
        if (typeof original !== 'function') return;
        owner[key] = function (this: unknown, ...args: any[]) {
            const before = event === 'NAVIGATION_API' ? historyEntry() : undefined;
            const detail: Detail = { target: targetDetail(this as EventTarget), stack: stack() };
            if (event === 'NAVIGATION_API') {
                detail.method = key;
                if (key === 'pushState' || key === 'replaceState') {
                    try { detail.destination = new URL(String(args[2] ?? location.pathname), location.origin).pathname; } catch { /* Invalid URLs still reach the native API. */ }
                    detail.key = args[0]?.key;
                } else {
                    detail.delta = args[0];
                    pendingHistoryCall = { method: key, delta: args[0], time: performance.now() };
                }
            } else detail.arguments = args;
            recordScrollDiagnostic(event, detail);
            const result = Reflect.apply(original, this, args);
            if (before && (key === 'pushState' || key === 'replaceState')) recordHistoryWrite(key, before);
            return result;
        };
    }
    for (const method of ['scrollTo', 'scrollBy', 'scroll']) wrap(window, method, 'WINDOW_SCROLL_API');
    for (const method of ['scrollTo', 'scrollBy', 'scroll', 'scrollIntoView']) wrap(Element.prototype, method, 'ELEMENT_SCROLL_API');
    wrap(HTMLElement.prototype, 'focus', 'FOCUS_API');
    for (const method of ['pushState', 'replaceState', 'go', 'back', 'forward']) wrap(history, method, 'NAVIGATION_API');
    const scrollTop = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    if (scrollTop?.get && scrollTop.set && scrollTop.configurable) {
        Object.defineProperty(Element.prototype, 'scrollTop', { ...scrollTop, set(value: number) {
            recordScrollDiagnostic('SCROLL_TOP_SET', { target: targetDetail(this), before: scrollTop.get!.call(this), value, stack: stack() });
            scrollTop.set!.call(this, value);
        } });
    }
    let touch: {x: number; y: number} | undefined;
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
        window.addEventListener(type, (event: TouchEvent) => {
            const point = event.touches[0] ?? event.changedTouches[0];
            if (type === 'touchstart' && point) touch = { x: point.clientX, y: point.clientY };
            recordScrollDiagnostic(type.toUpperCase(), { target: targetDetail(event.target), x: point?.clientX, y: point?.clientY,
                dx: point && touch ? point.clientX - touch.x : undefined, dy: point && touch ? point.clientY - touch.y : undefined,
                cancelable: event.cancelable, prevented: event.defaultPrevented });
        }, { passive: true });
    }
    window.addEventListener('popstate', event => {
        const before = observedHistory[observedHistoryIndex];
        const after = historyEntry();
        const delta = before?.index !== undefined && after.index !== undefined ? after.index - before.index : undefined;
        const knownIndex = observedHistory.findIndex(entry => entryMatches(entry, after));
        const observedDelta = knownIndex >= 0 ? knownIndex - observedHistoryIndex : undefined;
        const movement = delta || observedDelta;
        const requested = pendingHistoryCall && performance.now() - pendingHistoryCall.time < 1500 ? pendingHistoryCall : undefined;
        pendingHistoryCall = undefined;
        if (knownIndex >= 0) observedHistoryIndex = knownIndex;
        recordScrollDiagnostic('POPSTATE', { before, after, delta, observedDelta,
            direction: movement === undefined ? 'unknown' : movement < 0 ? 'back' : movement > 0 ? 'forward' : 'same entry',
            requested, eventState: historyStateForTrace(event.state), trusted: event.isTrusted });
    }, { capture: true });
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'wheel', 'focusin', 'resize']) {
        window.addEventListener(type, event => recordScrollDiagnostic(type.toUpperCase(), {
            target: targetDetail(event.target),
            ...(event instanceof PointerEvent ? { x: event.clientX, y: event.clientY, pointerType: event.pointerType } : {}),
            ...(event instanceof WheelEvent ? { dx: event.deltaX, dy: event.deltaY } : {}),
        }), { passive: true, capture: true });
    }
    window.addEventListener('scroll', event => recordScrollDiagnostic('SCROLL_EVENT', { target: targetDetail(event.target) }), { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => recordScrollDiagnostic('VISIBILITY', { visibility: document.visibilityState }));
    const saveBeforeLeaving = () => {
        try { sessionStorage.setItem(previousKey, JSON.stringify(entries.filter(entry => entry.event !== 'PREVIOUS_DOCUMENT').slice(-250))); } catch { /* Bounded, local-only diagnostics. */ }
    };
    // A beforeunload probe can itself alter BFCache eligibility. The separate
    // lifecycle panel offers a removable probe; ordinary scroll tracing uses
    // pagehide and does not install a beforeunload listener.
    window.addEventListener('pagehide', event => {
        recordScrollDiagnostic('PAGE_HIDE', { persisted: event.persisted }); saveBeforeLeaving();
    });
    window.addEventListener('pageshow', event => recordScrollDiagnostic('PAGE_SHOW', { persisted: event.persisted }));
    window.addEventListener('error', event => recordScrollDiagnostic('ERROR', { message: event.message, stack: event.error?.stack }));
    window.addEventListener('unhandledrejection', event => recordScrollDiagnostic('UNHANDLED_REJECTION', { message: event.reason?.message }));
    window.visualViewport?.addEventListener('resize', () => recordScrollDiagnostic('VISUAL_VIEWPORT_RESIZE'));
    window.visualViewport?.addEventListener('scroll', () => recordScrollDiagnostic('VISUAL_VIEWPORT_SCROLL'));

    const observe = () => {
        for (const [node, value] of tracked) {
            if (value.connected !== node.isConnected) {
                value.connected = node.isConnected;
                recordScrollDiagnostic(node.isConnected ? 'SCROLLER_MOUNTED' : 'SCROLLER_UNMOUNTED', { role: value.role, id: scrollDiagnosticIdentity(node) });
            }
        }
        for (const node of [document.scrollingElement, document.body, document.getElementById('root'),
            ...document.querySelectorAll('.filmee-home, .home-stream, .review-route-scroll, [data-review-route-layer], #main-content, .app-shell')]) {
            if (node instanceof HTMLElement) trackScrollDiagnosticElement(node, node === document.scrollingElement ? 'document.scrollingElement' : node.className || node.id || 'body');
        }
    };
    const mutations = new MutationObserver(records => {
        observe();
        for (const record of records) {
            const target = record.target instanceof Element ? record.target : null;
            if (record.type === 'attributes' && target && (tracked.has(target) || record.attributeName === 'aria-expanded')) {
                recordScrollDiagnostic('DOM_ATTRIBUTE', { target: targetDetail(target), attribute: record.attributeName,
                    before: record.oldValue, after: target.getAttribute(record.attributeName!) });
            }
        }
    });
    mutations.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeOldValue: true,
        attributeFilter: ['style', 'class', 'hidden', 'inert', 'aria-expanded', 'data-phase'] });
    const frame = () => {
        const current = snapshot();
        if (!previousFrame || current.windowY !== previousFrame.windowY || JSON.stringify(current.feed) !== JSON.stringify(previousFrame.feed)
            || JSON.stringify(current.reviewScroller) !== JSON.stringify(previousFrame.reviewScroller)
            || JSON.stringify(current.documentScroller) !== JSON.stringify(previousFrame.documentScroller)) {
            recordScrollDiagnostic('FRAME', { before: previousFrame, after: current });
            if (previousFrame && Number(previousFrame.windowY) > 500 && current.windowY < Number(previousFrame.windowY) - 500) {
                recordScrollDiagnostic('POSITION_DROP', { before: previousFrame, after: current });
            }
            const oldFeed = previousFrame?.feed as ReturnType<typeof geometry>;
            if (oldFeed && current.feed && oldFeed.id === current.feed.id && oldFeed.height - current.feed.height > 500) {
                recordScrollDiagnostic('FEED_HEIGHT_DROP', { before: oldFeed, after: current.feed });
            }
            const oldScroller = previousFrame?.documentScroller as ReturnType<typeof geometry>;
            if (oldScroller && current.documentScroller && oldScroller.id !== current.documentScroller.id) {
                recordScrollDiagnostic('DOCUMENT_SCROLLER_CHANGED', { before: oldScroller, after: current.documentScroller });
            }
        }
        previousFrame = current;
        requestAnimationFrame(frame);
    };
    observe(); recordScrollDiagnostic('DOCUMENT_START', { navigationType: performance.getEntriesByType('navigation')[0]?.toJSON().type });
    requestAnimationFrame(frame);
}
