import { describe, expect, it } from 'vitest';
import { resolveInstallIssue } from '../utils/pwaInstallEnvironment';

describe('PWA install environment', () => {
  it('rejects a production build served from an insecure LAN address', () => {
    expect(resolveInstallIssue({
      isSecureContext: false,
      protocol: 'http:',
      hostname: '192.168.2.20',
      production: true,
    })).toBe('insecure-origin');
  });

  it('rejects development mode even when the origin is secure', () => {
    expect(resolveInstallIssue({
      isSecureContext: true,
      protocol: 'https:',
      hostname: 'dev.filmee.test',
      production: false,
    })).toBe('development-build');
  });

  it('allows the production HTTPS origin', () => {
    expect(resolveInstallIssue({
      isSecureContext: true,
      protocol: 'https:',
      hostname: 'filmeeapp.com',
      production: true,
    })).toBeNull();
  });

  it('retains the browser localhost secure-context exception', () => {
    expect(resolveInstallIssue({
      isSecureContext: false,
      protocol: 'http:',
      hostname: 'localhost',
      production: true,
    })).toBeNull();
  });
});
