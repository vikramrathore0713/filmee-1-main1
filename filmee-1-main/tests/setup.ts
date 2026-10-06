import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

Object.defineProperty(window, "scrollTo", {
  configurable: true,
  value: vi.fn(),
});

const testWindow = window;
Object.defineProperty(window, "requestAnimationFrame", {
  configurable: true,
  writable: true,
  value: (callback: FrameRequestCallback) => testWindow.setTimeout(() => {
    // jsdom removes window methods when a file is disposed. A queued modal
    // restoration frame must not call back into that discarded document.
    if (typeof testWindow.requestAnimationFrame === "function") callback(0);
  }, 0),
});

Object.defineProperty(window, "cancelAnimationFrame", {
  configurable: true,
  writable: true,
  value: (handle: number) => testWindow.clearTimeout(handle),
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  document.body.style.cssText = "";
  document.documentElement.style.cssText = "";
});
