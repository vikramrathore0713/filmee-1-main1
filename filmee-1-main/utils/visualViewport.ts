const HEIGHT_PROPERTY = '--visual-viewport-height';
const OFFSET_TOP_PROPERTY = '--visual-viewport-offset-top';

function toPixelValue(value: number) {
  return `${Math.round(value * 100) / 100}px`;
}

/**
 * Keep viewport-dependent layouts tied to the part of the page that is
 * actually visible. This matters on mobile Safari where the browser chrome
 * and on-screen keyboard can make the visual viewport shorter than 100dvh.
 */
export function syncVisualViewportCssVariables() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const root = document.documentElement;
  const viewport = window.visualViewport;
  const height = viewport?.height ?? window.innerHeight;
  const offsetTop = viewport?.offsetTop ?? 0;

  root.style.setProperty(
    HEIGHT_PROPERTY,
    Number.isFinite(height) && height > 0 ? toPixelValue(height) : '100dvh',
  );
  root.style.setProperty(
    OFFSET_TOP_PROPERTY,
    Number.isFinite(offsetTop) ? toPixelValue(offsetTop) : '0px',
  );
}

/**
 * Install one app-lifetime viewport observer. Updates are coalesced to the
 * next animation frame because Safari can emit resize and scroll together
 * while its address bar is moving.
 */
export function installVisualViewportCssVariableSync() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => undefined;
  }

  let frame: number | null = null;
  const scheduleSync = () => {
    if (frame !== null) return;
    frame = window.requestAnimationFrame(() => {
      frame = null;
      syncVisualViewportCssVariables();
    });
  };
  const syncWhenVisible = () => {
    if (document.visibilityState === 'visible') scheduleSync();
  };
  const viewport = window.visualViewport;

  // Set the first value before React paints, then follow both browser-chrome
  // movement and traditional viewport changes for browsers without the API.
  syncVisualViewportCssVariables();
  viewport?.addEventListener('resize', scheduleSync);
  viewport?.addEventListener('scroll', scheduleSync);
  window.addEventListener('resize', scheduleSync);
  window.addEventListener('orientationchange', scheduleSync);
  window.addEventListener('pageshow', scheduleSync);
  document.addEventListener('visibilitychange', syncWhenVisible);

  return () => {
    if (frame !== null) window.cancelAnimationFrame(frame);
    viewport?.removeEventListener('resize', scheduleSync);
    viewport?.removeEventListener('scroll', scheduleSync);
    window.removeEventListener('resize', scheduleSync);
    window.removeEventListener('orientationchange', scheduleSync);
    window.removeEventListener('pageshow', scheduleSync);
    document.removeEventListener('visibilitychange', syncWhenVisible);
  };
}
