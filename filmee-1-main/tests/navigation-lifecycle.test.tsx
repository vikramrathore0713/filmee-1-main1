import React from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PwaProvider } from '../components/PwaProvider';
import {
    captureNavigationAfter, clearNavigationLifecycleTrace, copyNavigationLifecycleTrace,
    debugNavigationLifecycle, handlePwaAutomaticReload, initializeNavigationLifecycle,
    markNavigationComparison, navigationLifecycleSnapshot, setNavigationBeforeUnloadProbe,
    isPwaAutoReloadSuppressed,
} from '../utils/navigationLifecycle';

const registration = vi.hoisted(() => ({ options: null as { onNeedReload?: () => void } | null }));
vi.mock('../components/AuthProvider', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: (options: typeof registration.options) => {
    registration.options = options;
    return { offlineReady: [false, vi.fn()], needRefresh: [false, vi.fn()], updateServiceWorker: vi.fn() };
} }));
const events = () => JSON.parse(localStorage.getItem('filmee-nav-debug') ?? '[]');
const stop = () => {
    setNavigationBeforeUnloadProbe(false);
    window.__FILMEE_NAV_LIFECYCLE__?.cleanup.splice(0).forEach(cleanup => cleanup());
    delete window.__FILMEE_NAV_LIFECYCLE__;
};

beforeEach(() => {
    vi.stubGlobal('__FILMEE_NAV_DEBUG_PREVIEW__', true);
    vi.stubGlobal('__FILMEE_NAV_DEBUG_BUILD__', 'test-preview');
    vi.stubGlobal('__FILMEE_BLOCK_PWA_AUTO_RELOAD__', true);
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type: 'navigate', workerStart: 0 } as PerformanceNavigationTiming]);
});
afterEach(() => { stop(); vi.unstubAllGlobals(); });

describe('reload-surviving navigation diagnostics', () => {
    it('forwards history calls unchanged, logs their source and restores native methods on cleanup', () => {
        const go = vi.spyOn(history, 'go').mockImplementation(function (this: History, delta?: number) {
            expect(this).toBe(history);
            if (delta === 0) throw new DOMException('Inactive document', 'SecurityError');
        });
        initializeNavigationLifecycle();
        history.go(-1);
        expect(go).toHaveBeenCalledWith(-1);
        expect(events().find((item: any) => item.event === 'HISTORY_CALL').data).toMatchObject({ method: 'go', args: [-1] });
        expect(() => history.go(0)).toThrow('Inactive document');
        expect(events().some((item: any) => item.event === 'HISTORY_CALL_ERROR')).toBe(true);
        stop();
        expect(history.go).toBe(go);
    });

    it('observes Navigation API events without intercepting or cancelling them', () => {
        const navigation = new EventTarget();
        vi.stubGlobal('navigation', navigation);
        initializeNavigationLifecycle();
        const event = new Event('navigate', { cancelable: true });
        const intercept = vi.fn();
        Object.assign(event, { navigationType: 'traverse', userInitiated: true, canIntercept: true, intercept,
            destination: { url: 'https://example.com/home', sameDocument: false } });
        navigation.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
        expect(intercept).not.toHaveBeenCalled();
        expect(events().find((item: any) => item.event === 'BROWSER_NAVIGATE').data).toMatchObject({
            navigationType: 'traverse', userInitiated: true, destination: { sameDocument: false } });
    });

    it('initializes one boot outside React and journals requested lifecycle events with context', () => {
        const first = initializeNavigationLifecycle();
        expect(initializeNavigationLifecycle()).toBe(first);
        window.dispatchEvent(new Event('load'));
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        window.dispatchEvent(new PopStateEvent('popstate', { state: { idx: 4, key: 'home' } }));
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        expect(events().filter((item: any) => item.event === 'APP_BOOT')).toHaveLength(1);
        for (const event of ['APP_BOOT', 'LOAD', 'PAGESHOW', 'PAGEHIDE', 'POPSTATE', 'VISIBILITYCHANGE']) {
            expect(events().find((item: any) => item.event === event)).toMatchObject({
                bootId: first.bootId, pathname: location.pathname, historyLength: history.length,
                navigation: { type: 'navigate' }, scrollY: 0,
            });
        }
        expect(events().find((item: any) => item.event === 'PAGESHOW').data.persisted).toBe(true);
        expect(events().find((item: any) => item.event === 'PAGEHIDE').data.persisted).toBe(true);
        expect(navigationLifecycleSnapshot()?.beforeunloadProbe).toBe(false);
    });

    it('records beforeunload only through a removable opt-in probe', () => {
        initializeNavigationLifecycle();
        window.dispatchEvent(new Event('beforeunload'));
        expect(events().some((item: any) => item.event === 'BEFOREUNLOAD')).toBe(false);
        setNavigationBeforeUnloadProbe(true);
        window.dispatchEvent(new Event('beforeunload'));
        expect(events().filter((item: any) => item.event === 'BEFOREUNLOAD')).toHaveLength(1);
        window.dispatchEvent(new PageTransitionEvent('pagehide'));
        window.dispatchEvent(new Event('beforeunload'));
        expect(events().filter((item: any) => item.event === 'BEFOREUNLOAD')).toHaveLength(1);
        expect(navigationLifecycleSnapshot()?.beforeunloadProbe).toBe(false);
    });

    it('retains only the latest 100 events in localStorage and clears the trace without restarting', () => {
        const boot = initializeNavigationLifecycle().bootId;
        for (let i = 0; i < 120; i++) debugNavigationLifecycle('TEST_EVENT', { sequence: i });
        expect(events()).toHaveLength(100);
        expect(events()[0].data.sequence).toBe(20);
        expect(events()[99].data.sequence).toBe(119);
        clearNavigationLifecycleTrace();
        expect(events().map((item: any) => item.event)).toEqual(['TRACE_CLEARED']);
        expect(window.__FILMEE_NAV_LIFECYCLE__?.bootId).toBe(boot);
    });

    it('copies current information and chronological persisted events as plain text', async () => {
        initializeNavigationLifecycle();
        const writeText = vi.fn().mockResolvedValue(undefined);
        vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
        expect(await copyNavigationLifecycleTrace()).toBe(true);
        const copied = JSON.parse(writeText.mock.calls[0][0]);
        expect(copied.current.bootId).toBe(window.__FILMEE_NAV_LIFECYCLE__?.bootId);
        expect(copied.events[0].event).toBe('APP_BOOT');
        expect(copied.notes.beforeunload).toContain('Baseline OFF');
    });

    it('keeps the journal and comparison marker across a genuine entry-point reinitialization', () => {
        const originalBoot = initializeNavigationLifecycle().bootId;
        markNavigationComparison('edgeBack');
        stop();
        vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type: 'back_forward' } as PerformanceNavigationTiming]);
        const next = initializeNavigationLifecycle();
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
        captureNavigationAfter();
        expect(next.bootId).not.toBe(originalBoot);
        expect(events().filter((item: any) => item.event === 'APP_BOOT')).toHaveLength(2);
        const result = JSON.parse(localStorage.getItem('filmee-nav-debug-meta')!).trials.edgeBack.result;
        expect(result).toMatchObject({ bootIdChanged: true, newBootAfterMark: true, navigationType: 'back_forward',
            historyTraversalObserved: true, bfcacheRestored: false });
    });
});

describe('temporary PWA reload experiment', () => {
    it('keeps the preview panel enabled when the isolated reload-blocking experiment is off', () => {
        vi.stubGlobal('__FILMEE_BLOCK_PWA_AUTO_RELOAD__', false);
        expect(isPwaAutoReloadSuppressed()).toBe(false);
        expect(initializeNavigationLifecycle().enabled).toBe(true);
        expect(navigationLifecycleSnapshot()?.pwaAutoReloadSuppressed).toBe(false);
    });

    it('connects the plugin reload callback to a persisted blocked attempt without a new boot', () => {
        const boot = initializeNavigationLifecycle().bootId;
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        render(<PwaProvider><p>FILMEE</p></PwaProvider>);
        registration.options!.onNeedReload!();
        expect(events().map((item: any) => item.event)).toContain('PWA_RELOAD_ATTEMPT_BLOCKED');
        expect(events().some((item: any) => item.event === 'LOCATION_RELOAD')).toBe(false);
        expect(window.__FILMEE_NAV_LIFECYCLE__?.bootId).toBe(boot);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('PWA attempted automatic reload'));
    });

    it('preserves the library default reload behavior outside the diagnostic preview', () => {
        vi.stubGlobal('__FILMEE_NAV_DEBUG_PREVIEW__', false);
        const reload = vi.fn();
        const actualWindow = window;
        vi.stubGlobal('window', { location: { reload } });
        handlePwaAutomaticReload();
        expect(reload).toHaveBeenCalledTimes(1);
        vi.stubGlobal('window', actualWindow);
    });
});
