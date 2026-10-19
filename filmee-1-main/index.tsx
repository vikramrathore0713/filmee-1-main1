import React from 'react';
import ReactDOM from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import { Analytics } from '@vercel/analytics/react';
import App from './App';
import './src/index.css';
import { migrateLegacyStandaloneHomeLaunch } from './utils/pwaLaunch';
import { installVisualViewportCssVariableSync } from './utils/visualViewport';

migrateLegacyStandaloneHomeLaunch();
// The app owns scroll memory, including interactive/system Back. Browser
// restoration must not run later and overwrite the retained screen's position.
window.history.scrollRestoration = 'manual';

const removeVisualViewportSync = installVisualViewportCssVariableSync();
if (import.meta.hot) {
  import.meta.hot.dispose(removeVisualViewportSync);
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <App />
      <Analytics />
    </MotionConfig>
  </React.StrictMode>
);

type PwaMetricDetail = {
  name?: string;
  params?: Record<string, string | number | boolean>;
};

const pendingPwaMetrics: PwaMetricDetail[] = [];
let pwaMetricTracker: ((name: string, params?: PwaMetricDetail['params']) => void) | null = null;

window.addEventListener('filmee:pwa-event', (event) => {
  const detail = (event as CustomEvent<PwaMetricDetail>).detail;
  if (!detail?.name) return;
  if (pwaMetricTracker) pwaMetricTracker(detail.name, detail.params);
  else pendingPwaMetrics.push(detail);
});

const startDeferredMonitoring = () => {
  void import('./utils/performanceMetrics').then(({ startPerformanceMonitoring, trackPwaEvent }) => {
    pwaMetricTracker = trackPwaEvent;
    startPerformanceMonitoring();
    pendingPwaMetrics.splice(0).forEach((detail) => {
      if (detail.name) pwaMetricTracker?.(detail.name, detail.params);
    });
  }).catch(() => {
    // Optional monitoring chunks can be unavailable during an offline launch.
  });
};

const idleWindow = window as Window & {
  requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
};
if (idleWindow.requestIdleCallback) {
  idleWindow.requestIdleCallback(startDeferredMonitoring, { timeout: 3000 });
} else {
  window.setTimeout(startDeferredMonitoring, 1500);
}
