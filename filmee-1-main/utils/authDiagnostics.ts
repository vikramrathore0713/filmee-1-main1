import { readSessionStorage, writeSessionStorage, removeSessionStorage } from './browserStorage';

type Detail = {
  durationMs?: number;
  account?: string;
  sequence?: number;
  phase?: string;
  reason?: string;
  source?: string;
  verified?: boolean;
  required?: boolean;
  cachedMatch?: boolean;
  destination?: string;
};
const entries: Array<{ time: string; event: string; detail: Detail }> = [];
const aliases = new Map<string, string>();
const allowedDetails = new Set([
  'durationMs',
  'account',
  'sequence',
  'phase',
  'reason',
  'source',
  'verified',
  'required',
  'cachedMatch',
  'destination',
]);
export function authAccountAlias(uid: string) {
  if (!aliases.has(uid)) aliases.set(uid, `account-${aliases.size + 1}`);
  return aliases.get(uid)!;
}
export function recordAuthDiagnostic(event: string, detail: Detail = {}) {
  const safeDetail = Object.fromEntries(Object.entries(detail).filter(([key]) => allowedDetails.has(key))) as Detail;
  const entry = { time: new Date().toISOString(), event, detail: safeDetail };
  entries.push(entry);
  if (entries.length > 200) entries.shift();
  if (readSessionStorage('filmee:auth-debug') === '1') console.debug('[Filmee auth]', entry);
}
export function readAuthDiagnostics() {
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    online: navigator.onLine,
    standalone:
      matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller),
    events: entries.map((entry) => ({ ...entry, detail: { ...entry.detail } })),
  };
}
if (typeof window !== 'undefined') {
  const option = new URLSearchParams(location.search).get('authDebug');
  if (option === '1') writeSessionStorage('filmee:auth-debug', '1');
  if (option === '0') removeSessionStorage('filmee:auth-debug');
  Object.assign(window, {
    __filmeeAuthDiagnostics: {
      read: readAuthDiagnostics,
      clear: () => {
        entries.length = 0;
      },
    },
  });
}
