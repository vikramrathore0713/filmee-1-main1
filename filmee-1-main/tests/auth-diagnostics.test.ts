import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authAccountAlias, readAuthDiagnostics, recordAuthDiagnostic } from '../utils/authDiagnostics';

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => ({ matches: false })),
  });
  (window as any).__filmeeAuthDiagnostics.clear();
});
describe('private bounded auth diagnostics', () => {
  it('aliases accounts and never records unexpected personal/token fields', () => {
    const alias = authAccountAlias('private-firebase-uid');
    recordAuthDiagnostic('resolution_started', {
      account: alias,
      reason: 'identity',
      email: 'private@example.test',
      token: 'secret',
    } as any);
    const output = JSON.stringify(readAuthDiagnostics());
    expect(authAccountAlias('private-firebase-uid')).toBe(alias);
    expect(output).toContain(alias);
    expect(output).not.toContain('private-firebase-uid');
    expect(output).not.toContain('private@example.test');
    expect(output).not.toContain('secret');
  });
  it('keeps only the most recent 200 events and exports copies', () => {
    for (let sequence = 0; sequence < 210; sequence++) recordAuthDiagnostic('test', { sequence });
    const snapshot = readAuthDiagnostics();
    expect(snapshot.events).toHaveLength(200);
    expect(snapshot.events[0].detail.sequence).toBe(10);
    snapshot.events[0].detail.sequence = -1;
    expect(readAuthDiagnostics().events[0].detail.sequence).toBe(10);
  });
  it('continues diagnosing when session storage is blocked without console logging by default', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
    expect(() => recordAuthDiagnostic('session_initializing')).not.toThrow();
    expect(debug).not.toHaveBeenCalled();
    expect(readAuthDiagnostics().events).toHaveLength(1);
  });
});
