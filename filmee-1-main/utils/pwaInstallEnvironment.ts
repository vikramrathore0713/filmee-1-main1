export type InstallIssue = 'insecure-origin' | 'development-build' | null;

function isLoopbackHostname(hostname: string) {
  return hostname === 'localhost'
    || hostname === '127.0.0.1'
    || hostname === '[::1]'
    || hostname.endsWith('.localhost');
}

export function resolveInstallIssue({
  isSecureContext,
  protocol,
  hostname,
  production,
}: {
  isSecureContext: boolean;
  protocol: string;
  hostname: string;
  production: boolean;
}): InstallIssue {
  const secureOrigin = isSecureContext
    || protocol === 'https:'
    || (protocol === 'http:' && isLoopbackHostname(hostname));

  if (!secureOrigin) return 'insecure-origin';
  if (!production) return 'development-build';
  return null;
}

/**
 * The generated manifest and worker deliberately exist only in production.
 * A LAN HTTP address can be saved as an iOS browser shortcut, but it cannot
 * provide Filmee's secure, standalone PWA lifecycle.
 */
export function getInstallIssue(): InstallIssue {
  if (typeof window === 'undefined') return null;
  return resolveInstallIssue({
    isSecureContext: window.isSecureContext === true,
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    production: import.meta.env.PROD,
  });
}
