import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrateLegacyStandaloneHomeLaunch } from '../utils/pwaLaunch';

const originalStandalone = Object.getOwnPropertyDescriptor(navigator, 'standalone');
const originalGetEntriesByType = performance.getEntriesByType;

function setStandalone(value: boolean) {
  Object.defineProperty(navigator, 'standalone', {
    configurable: true,
    value,
  });
}

function setNavigationType(type: NavigationTimingType) {
  Object.defineProperty(performance, 'getEntriesByType', {
    configurable: true,
    value: vi.fn(() => [{ type }]),
  });
}

describe('legacy installed launch migration', () => {
  beforeEach(() => {
    setStandalone(true);
    setNavigationType('navigate');
    window.history.replaceState({ idx: 0 }, '', '/');
  });

  afterEach(() => {
    if (originalStandalone) Object.defineProperty(navigator, 'standalone', originalStandalone);
    else Reflect.deleteProperty(navigator, 'standalone');
    Object.defineProperty(performance, 'getEntriesByType', {
      configurable: true,
      value: originalGetEntriesByType,
    });
  });

  it('moves a cold standalone /home document launch to the public root', () => {
    window.history.replaceState({ idx: 0 }, '', '/home');

    expect(migrateLegacyStandaloneHomeLaunch()).toBe(true);
    expect(window.location.pathname).toBe('/');
  });

  it('does not intercept normal in-app Home navigation', () => {
    window.history.replaceState({ idx: 2 }, '', '/home');

    expect(migrateLegacyStandaloneHomeLaunch()).toBe(false);
    expect(window.location.pathname).toBe('/home');
  });

  it('does not intercept the explicit Home app shortcut', () => {
    window.history.replaceState({ idx: 0 }, '', '/home?source=pwa-shortcut');

    expect(migrateLegacyStandaloneHomeLaunch()).toBe(false);
    expect(window.location.pathname).toBe('/home');
  });

  it('does not turn a standalone Home reload into a landing launch', () => {
    setNavigationType('reload');
    window.history.replaceState({ idx: 0 }, '', '/home');

    expect(migrateLegacyStandaloneHomeLaunch()).toBe(false);
    expect(window.location.pathname).toBe('/home');
  });
});
