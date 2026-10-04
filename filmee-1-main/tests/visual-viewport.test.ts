import { afterEach, describe, expect, it, vi } from 'vitest';
import { installVisualViewportCssVariableSync, syncVisualViewportCssVariables } from '../utils/visualViewport';

const originalViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
const originalStandalone = Object.getOwnPropertyDescriptor(navigator, 'standalone');
afterEach(() => {
  vi.restoreAllMocks();
  if (originalViewport) Object.defineProperty(window, 'visualViewport', originalViewport);
  else delete (window as Window & { visualViewport?: VisualViewport }).visualViewport;
  if (originalStandalone) Object.defineProperty(navigator, 'standalone', originalStandalone);
  else delete (navigator as Navigator & { standalone?: boolean }).standalone;
  document.querySelector('[data-viewport-test]')?.remove();
});

function setViewport(height: number, options: { standalone?: boolean; offsetTop?: number; scale?: number } = {}) {
  const viewport = new EventTarget();
  Object.assign(viewport, { height, offsetTop: options.offsetTop ?? 0, scale: options.scale ?? 1 });
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(844);
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
  Object.defineProperty(navigator, 'standalone', { configurable: true, value: options.standalone ?? true });
  return viewport as EventTarget & { height: number; offsetTop: number };
}

describe('visual viewport sizing', () => {
  it('fills the standalone canvas when Safari reports a small bottom shortfall', () => {
    setViewport(790);
    syncVisualViewportCssVariables();
    expect(document.documentElement.style.getPropertyValue('--visual-viewport-height')).toBe('844px');
    expect(document.documentElement.style.getPropertyValue('--visual-viewport-offset-top')).toBe('0px');
  });

  it.each([335, 410, 640])('preserves the keyboard viewport at %ipx', height => {
    setViewport(height);
    syncVisualViewportCssVariables();
    expect(document.documentElement.style.getPropertyValue('--visual-viewport-height')).toBe(`${height}px`);
  });

  it.each(['textarea', 'input', 'select', 'div'])('preserves small keyboard/accessory resizes while %s is focused', tag => {
    setViewport(330);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(390);
    const field = document.createElement(tag);
    field.dataset.viewportTest = '';
    if (tag === 'div') { field.contentEditable = 'true'; field.setAttribute('contenteditable', 'true'); field.tabIndex = 0; }
    document.body.append(field);
    field.focus();
    syncVisualViewportCssVariables();
    expect(document.documentElement.style.getPropertyValue('--visual-viewport-height')).toBe('330px');
  });

  it('restores an idle bottom shortfall when the keyboard closes but typing focus remains', () => {
    const viewport = setViewport(790);
    syncVisualViewportCssVariables();
    const field = document.createElement('textarea');
    field.dataset.viewportTest = '';
    document.body.append(field);
    field.focus();
    viewport.height = 730;
    syncVisualViewportCssVariables();
    expect(document.documentElement.style.getPropertyValue('--visual-viewport-height')).toBe('730px');
    viewport.height = 790;
    syncVisualViewportCssVariables();
    expect(document.documentElement.style.getPropertyValue('--visual-viewport-height')).toBe('844px');
    expect(document.activeElement).toBe(field);
  });

  it('does not reuse the portrait idle height for a landscape keyboard', () => {
    const viewport = setViewport(790);
    syncVisualViewportCssVariables();
    const field = document.createElement('textarea');
    field.dataset.viewportTest = '';
    document.body.append(field);
    field.focus();
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(390);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(844);
    viewport.height = 330;
    syncVisualViewportCssVariables();
    expect(document.documentElement.style.getPropertyValue('--visual-viewport-height')).toBe('330px');
  });

  it('restores the idle canvas when a keyboard shrinks both layout and visual viewports', () => {
    const viewport = setViewport(790);
    syncVisualViewportCssVariables();
    const field = document.createElement('textarea');
    field.dataset.viewportTest = '';
    document.body.append(field);
    field.focus();
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(335);
    viewport.height = 335;
    syncVisualViewportCssVariables();
    expect(document.documentElement.style.getPropertyValue('--visual-viewport-height')).toBe('335px');
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(844);
    viewport.height = 790;
    syncVisualViewportCssVariables();
    expect(document.documentElement.style.getPropertyValue('--visual-viewport-height')).toBe('844px');
  });

  it.each([
    { standalone: false },
    { offsetTop: 24 },
    { scale: 1.2 },
  ])('preserves the reported viewport for browser chrome, panning and zoom (%j)', options => {
    setViewport(790, options);
    syncVisualViewportCssVariables();
    expect(document.documentElement.style.getPropertyValue('--visual-viewport-height')).toBe('790px');
    expect(document.documentElement.style.getPropertyValue('--visual-viewport-offset-top')).toBe(`${options.offsetTop ?? 0}px`);
  });

  it('restores the full standalone canvas after closing the keyboard or resuming', async () => {
    const viewport = setViewport(335, { offsetTop: 36 });
    const remove = installVisualViewportCssVariableSync();
    try {
      expect(document.documentElement.style.getPropertyValue('--visual-viewport-height')).toBe('335px');
      viewport.height = 790;
      viewport.offsetTop = 0;
      window.dispatchEvent(new Event('pageshow'));
      await vi.waitFor(() => expect(document.documentElement.style.getPropertyValue('--visual-viewport-height')).toBe('844px'));
      expect(document.documentElement.style.getPropertyValue('--visual-viewport-offset-top')).toBe('0px');
    } finally {
      remove();
    }
  });
});
