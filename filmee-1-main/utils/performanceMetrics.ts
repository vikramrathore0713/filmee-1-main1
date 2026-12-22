import { loadAnalytics } from '../src/firebase';

type MetricName = 'LCP' | 'CLS' | 'INP';

const metricValues: Record<MetricName, number> = { LCP: 0, CLS: 0, INP: 0 };
let reported = false;

type AnalyticsParams = Record<string, string | number | boolean>;

const sendEvent = async (name: string, params: AnalyticsParams) => {
    if (!import.meta.env.PROD || navigator.onLine === false) return;
    try {
        const analytics = await loadAnalytics();
        if (!analytics) return;
        const { logEvent } = await import('firebase/analytics');
        logEvent(analytics, name, params);
    } catch {
        // Metrics must never affect product behavior.
    }
};

export function trackReviewImage(action: 'generated' | 'downloaded' | 'shared' | 'save_sheet', format: string) {
    void sendEvent(`review_image_${action}`, { share_format: format });
}

const reportMetrics = () => {
    if (reported) return;
    reported = true;
    void sendEvent('web_vitals', {
        lcp_ms: Math.round(metricValues.LCP),
        cls_milli: Math.round(metricValues.CLS * 1000),
        inp_ms: Math.round(metricValues.INP),
        standalone: window.matchMedia('(display-mode: standalone)').matches,
    });
};

export const startPerformanceMonitoring = () => {
    if (!import.meta.env.PROD || typeof PerformanceObserver === 'undefined') return;

    try {
        const lcpObserver = new PerformanceObserver((list) => {
            const entries = list.getEntries();
            const latest = entries[entries.length - 1];
            if (latest) metricValues.LCP = latest.startTime;
        });
        lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {
        // Unsupported entry type.
    }

    try {
        const clsObserver = new PerformanceObserver((list) => {
            list.getEntries().forEach((entry) => {
                const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
                if (!shift.hadRecentInput) metricValues.CLS += shift.value || 0;
            });
        });
        clsObserver.observe({ type: 'layout-shift', buffered: true });
    } catch {
        // Unsupported entry type.
    }

    try {
        const inpObserver = new PerformanceObserver((list) => {
            list.getEntries().forEach((entry) => {
                const event = entry as PerformanceEntry & { duration?: number; interactionId?: number };
                if (event.interactionId && (event.duration || 0) > metricValues.INP) {
                    metricValues.INP = event.duration || 0;
                }
            });
        });
        inpObserver.observe({ type: 'event', buffered: true, durationThreshold: 40 } as PerformanceObserverInit);
    } catch {
        // Unsupported entry type.
    }

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') reportMetrics();
    }, { once: true });
};

export const trackPwaEvent = (
    action: string,
    params: AnalyticsParams = {},
) => {
    void sendEvent('pwa_lifecycle', { action, ...params });
};
