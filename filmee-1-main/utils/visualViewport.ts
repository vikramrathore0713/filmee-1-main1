import { isStandaloneDisplayMode } from './pwaLaunch';

const HEIGHT_PROPERTY = '--visual-viewport-height';
const OFFSET_TOP_PROPERTY = '--visual-viewport-offset-top';
// iOS Home Screen mode can retain a browser-chrome-sized bottom shortfall
// after launch/resume. Active text entries use the measured keyboard viewport
// until it returns to a known idle height; accessory bars can also produce
// small reductions in landscape.
const MAX_STANDALONE_BOTTOM_SHORTFALL = 120;
const NON_TEXT_INPUT_TYPES = new Set(['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'file', 'color', 'hidden', 'image']);
let standaloneIdleViewport: { viewport: VisualViewport | null; width: number; height: number; visualHeight: number } | null = null;

function hasFocusedTextEntry() {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement) return !NON_TEXT_INPUT_TYPES.has(active.type);
  return active instanceof Element && (
    active.matches('textarea, select')
    || Boolean(active.closest('[contenteditable]:not([contenteditable="false"])'))
  );
}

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
  const visualHeight = viewport?.height ?? window.innerHeight;
  const offsetTop = viewport?.offsetTop ?? 0;
  const bottomShortfall = window.innerHeight - visualHeight;
  const focusedTextEntry = hasFocusedTextEntry();
  const isUnpannedStandaloneViewport = isStandaloneDisplayMode()
    && (viewport?.scale ?? 1) === 1
    && offsetTop === 0;
  // Keep the idle measurement scoped to the current layout/orientation. It
  // lets keyboard dismissal restore a full canvas even if focus stays in the
  // field, without mistaking an accessory-bar reduction for an idle inset.
  if (standaloneIdleViewport?.viewport !== viewport
    || standaloneIdleViewport?.width !== window.innerWidth
    || (!focusedTextEntry && standaloneIdleViewport?.height !== window.innerHeight)) standaloneIdleViewport = null;
  if (isUnpannedStandaloneViewport && !focusedTextEntry
    && bottomShortfall >= 0 && bottomShortfall <= MAX_STANDALONE_BOTTOM_SHORTFALL) {
    standaloneIdleViewport = { viewport, width: window.innerWidth, height: window.innerHeight, visualHeight };
  }
  const hasReturnedToIdleViewport = standaloneIdleViewport
    && visualHeight >= standaloneIdleViewport.visualHeight;
  const hasStandaloneBottomShortfall = isUnpannedStandaloneViewport
    && (!focusedTextEntry || hasReturnedToIdleViewport)
    && bottomShortfall > 0
    && bottomShortfall <= MAX_STANDALONE_BOTTOM_SHORTFALL;
  const height = hasStandaloneBottomShortfall ? window.innerHeight : visualHeight;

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
