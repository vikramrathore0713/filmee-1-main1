import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Download, MoreVertical, RefreshCw, Share2, ShieldAlert, Smartphone, ToggleRight, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useAuth } from './AuthProvider';
import { Logo } from './Logo';
import { Modal, ModalContent } from './ui';
import { getInstallIssue, type InstallIssue } from '../utils/pwaInstallEnvironment';
import { isStandaloneDisplayMode } from '../utils/pwaLaunch';
import { hasUnsavedComposerWork } from '../utils/pwaUpdate';

export { isStandaloneDisplayMode } from '../utils/pwaLaunch';

export type InstallState = 'unsupported' | 'browser-menu' | 'prompt-ready' | 'ios-instructions' | 'installed';

interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaContextValue {
    installState: InstallState;
    installIssue: InstallIssue;
    isStandalone: boolean;
    requestInstall: () => Promise<void>;
    showInstallHelp: () => void;
}

const PwaContext = createContext<PwaContextValue | null>(null);
const INSTALL_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

function isAppleMobileBrowser() {
    if (typeof navigator === 'undefined') return false;
    const navigatorWithPlatform = navigator as Navigator & { userAgentData?: { platform?: string } };
    const platform = navigatorWithPlatform.userAgentData?.platform || navigator.platform || '';
    return /iPad|iPhone|iPod/.test(navigator.userAgent)
        || (/Mac/.test(platform) && navigator.maxTouchPoints > 1);
}

function initialInstallState(): InstallState {
    if (isStandaloneDisplayMode()) return 'installed';
    if (getInstallIssue()) return 'unsupported';
    if (isAppleMobileBrowser()) return 'ios-instructions';
    if ('serviceWorker' in navigator) return 'browser-menu';
    return 'unsupported';
}

function emitPwaEvent(name: string, detail: Record<string, unknown> = {}) {
    window.dispatchEvent(new CustomEvent('filmee:pwa-event', { detail: { name, params: detail } }));
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
    const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
    const [installState, setInstallState] = useState<InstallState>(initialInstallState);
    const [isStandalone, setIsStandalone] = useState(isStandaloneDisplayMode);
    const [helpOpen, setHelpOpen] = useState(false);
    const [reloadBlocked, setReloadBlocked] = useState(false);
    const [serviceWorkerRegistration, setServiceWorkerRegistration] = useState<ServiceWorkerRegistration | null>(null);
    const installIssue = useMemo(getInstallIssue, []);

    const {
        offlineReady: [offlineReady, setOfflineReady],
        needRefresh: [needRefresh, setNeedRefresh],
        updateServiceWorker,
    } = useRegisterSW({
        immediate: import.meta.env.PROD,
        onRegisteredSW(_swUrl, registration) {
            if (registration) setServiceWorkerRegistration(registration);
        },
        onRegisterError(error) {
            console.error('[PWA] Service worker registration failed', error);
        },
    });

    useEffect(() => {
        if (!serviceWorkerRegistration) return;

        let updateInFlight = false;
        const checkForUpdate = () => {
            if (!navigator.onLine || updateInFlight) return;
            updateInFlight = true;
            void serviceWorkerRegistration.update()
                .catch(() => undefined)
                .finally(() => {
                    updateInFlight = false;
                });
        };
        const checkWhenVisible = () => {
            if (document.visibilityState === 'visible') checkForUpdate();
        };

        // Mobile PWAs are commonly suspended instead of reloaded. Check on
        // every foreground/online return so an old application shell does not
        // remain active until the hourly timer happens to fire.
        checkForUpdate();
        const timer = window.setInterval(checkForUpdate, 60 * 60 * 1000);
        window.addEventListener('online', checkForUpdate);
        window.addEventListener('pageshow', checkForUpdate);
        document.addEventListener('visibilitychange', checkWhenVisible);

        return () => {
            window.clearInterval(timer);
            window.removeEventListener('online', checkForUpdate);
            window.removeEventListener('pageshow', checkForUpdate);
            document.removeEventListener('visibilitychange', checkWhenVisible);
        };
    }, [serviceWorkerRegistration]);

    useEffect(() => {
        const displayMode = typeof window.matchMedia === 'function'
            ? window.matchMedia('(display-mode: standalone)')
            : null;
        const handleDisplayMode = () => {
            const standalone = isStandaloneDisplayMode();
            setIsStandalone(standalone);
            if (standalone) setInstallState('installed');
        };
        const handleBeforeInstallPrompt = (event: Event) => {
            const promptEvent = event as BeforeInstallPromptEvent;
            promptEvent.preventDefault();
            deferredPromptRef.current = promptEvent;
            setInstallState('prompt-ready');
        };
        const handleInstalled = () => {
            deferredPromptRef.current = null;
            setIsStandalone(true);
            setInstallState('installed');
            setHelpOpen(false);
            emitPwaEvent('installed');
        };

        displayMode?.addEventListener('change', handleDisplayMode);
        window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
        window.addEventListener('appinstalled', handleInstalled);
        return () => {
            displayMode?.removeEventListener('change', handleDisplayMode);
            window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
            window.removeEventListener('appinstalled', handleInstalled);
        };
    }, []);

    useEffect(() => {
        if (!installIssue || !isAppleMobileBrowser() || isStandalone) return;

        const noticeKey = 'filmee:pwa-invalid-install-notice';
        try {
            if (sessionStorage.getItem(noticeKey)) return;
            sessionStorage.setItem(noticeKey, 'shown');
        } catch {
            // Still explain the invalid install environment when storage is restricted.
        }

        setHelpOpen(true);
        emitPwaEvent('install_environment_blocked', { reason: installIssue });
    }, [installIssue, isStandalone]);

    const showInstallHelp = useCallback(() => {
        if (installState !== 'installed') {
            setHelpOpen(true);
            emitPwaEvent('install_prompt', { source: 'settings', installState });
        }
    }, [installState]);

    const requestInstall = useCallback(async () => {
        if (installState === 'installed') return;
        const promptEvent = deferredPromptRef.current;
        if (!promptEvent) {
            showInstallHelp();
            return;
        }

        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        emitPwaEvent(choice.outcome === 'dismissed' ? 'install_dismissed' : 'install_prompt', { outcome: choice.outcome });
        if (choice.outcome === 'accepted') {
            setInstallState('installed');
        } else {
            setInstallState(isAppleMobileBrowser() ? 'ios-instructions' : 'browser-menu');
        }
        deferredPromptRef.current = null;
    }, [installState, showInstallHelp]);

    const reloadUpdate = useCallback(() => {
        if (hasUnsavedComposerWork()) {
            setReloadBlocked(true);
            return;
        }
        emitPwaEvent('updated');
        void updateServiceWorker(true);
    }, [updateServiceWorker]);

    const deferUpdate = useCallback(() => {
        emitPwaEvent('update_deferred');
        setNeedRefresh(false);
    }, [setNeedRefresh]);

    const value = useMemo<PwaContextValue>(() => ({
        installState,
        installIssue,
        isStandalone,
        requestInstall,
        showInstallHelp,
    }), [installIssue, installState, isStandalone, requestInstall, showInstallHelp]);

    useEffect(() => {
        if (needRefresh) emitPwaEvent('update_ready');
    }, [needRefresh]);

    useEffect(() => {
        if (!reloadBlocked) return;
        const timer = window.setInterval(() => {
            if (!hasUnsavedComposerWork()) setReloadBlocked(false);
        }, 750);
        return () => window.clearInterval(timer);
    }, [reloadBlocked]);

    return (
        <PwaContext.Provider value={value}>
            {children}

            <Modal
                isOpen={helpOpen}
                onClose={() => setHelpOpen(false)}
                className="w-full max-w-sm"
                ariaLabel="Install Filmee"
            >
                <ModalContent className="border-border bg-card p-0" onClose={() => setHelpOpen(false)}>
                    <div className="p-6 pb-5">
                        <Logo compact size="h-11" />
                        <p className="mt-5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-primary">Filmee on your phone</p>
                        <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-foreground">
                            {installIssue ? 'Add Filmee again.' : 'Add Filmee to your phone.'}
                        </h2>
                        <p className="mt-2 text-sm leading-6 text-muted-foreground">
                            {installIssue
                                ? 'Open the Filmee website, then follow these steps.'
                                : 'Add it to your home screen. Tap the Filmee icon to open it.'}
                        </p>

                        {installIssue && (
                            <div className="mt-4 rounded-xl border border-amber-400/35 bg-amber-400/10 p-3 text-sm leading-5 text-amber-100" role="alert">
                                <div className="flex items-start gap-3">
                                    <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
                                    <div>
                                        <p className="font-extrabold">
                                            {installIssue === 'insecure-origin' ? 'Open the secure Filmee link.' : 'You are on a test page.'}
                                        </p>
                                        <p className="mt-1 text-xs leading-5 text-amber-100/80">
                                            {installIssue === 'insecure-origin'
                                                ? 'Use the Filmee link that starts with https:// to add the app.'
                                                : 'Open the Filmee website to add the app to your phone.'}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {isAppleMobileBrowser() ? (
                            <ol aria-label="iPhone and iPad steps" className="mt-5 space-y-3 text-sm font-semibold text-foreground">
                                <li className="flex items-center gap-3 rounded-xl border border-border bg-muted/45 p-3">
                                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary"><Compass className="h-5 w-5" aria-hidden="true" /></span>
                                    <span>1. Open Filmee in <strong>Safari</strong>.</span>
                                </li>
                                <li className="flex items-center gap-3 rounded-xl border border-border bg-muted/45 p-3">
                                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary"><Share2 className="h-5 w-5" aria-hidden="true" /></span>
                                    <span>2. Tap <strong>Share</strong> — the square with an up arrow.</span>
                                </li>
                                <li className="flex items-center gap-3 rounded-xl border border-border bg-muted/45 p-3">
                                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary"><Smartphone className="h-5 w-5" aria-hidden="true" /></span>
                                    <span>3. Tap <strong>Add to Home Screen</strong>.</span>
                                </li>
                                <li className="flex items-center gap-3 rounded-xl border border-border bg-muted/45 p-3">
                                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary"><ToggleRight className="h-5 w-5" aria-hidden="true" /></span>
                                    <span>4. If you see <strong>Open as Web App</strong>, keep it on. Tap <strong>Add</strong>.</span>
                                </li>
                            </ol>
                        ) : /Android/.test(navigator.userAgent) ? (
                            <ol aria-label="Android steps" className="mt-5 space-y-3 text-sm font-semibold text-foreground">
                                <li className="flex items-center gap-3 rounded-xl border border-border bg-muted/45 p-3">
                                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary"><Compass className="h-5 w-5" aria-hidden="true" /></span>
                                    <span>1. Open Filmee in <strong>Chrome</strong>.</span>
                                </li>
                                <li className="flex items-center gap-3 rounded-xl border border-border bg-muted/45 p-3">
                                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary"><MoreVertical className="h-5 w-5" aria-hidden="true" /></span>
                                    <span>2. Tap the <strong>three dots</strong> at the top right.</span>
                                </li>
                                <li className="flex items-center gap-3 rounded-xl border border-border bg-muted/45 p-3">
                                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary"><Smartphone className="h-5 w-5" aria-hidden="true" /></span>
                                    <span>3. Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.</span>
                                </li>
                                <li className="flex items-center gap-3 rounded-xl border border-border bg-muted/45 p-3">
                                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary"><Download className="h-5 w-5" aria-hidden="true" /></span>
                                    <span>4. Tap <strong>Install</strong> or <strong>Add</strong> to finish.</span>
                                </li>
                            </ol>
                        ) : (
                            <div className="mt-5 flex items-center gap-3 rounded-xl border border-border bg-muted/45 p-3 text-sm font-semibold text-foreground">
                                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary">
                                    <MoreVertical className="h-5 w-5" aria-hidden="true" />
                                </span>
                                <span>Open the browser menu. Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</span>
                            </div>
                        )}
                        {isAppleMobileBrowser() && (
                            <p className="mt-4 text-xs leading-5 text-muted-foreground">
                                If an old Filmee icon opens in your browser, remove it and follow these steps again.
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => setHelpOpen(false)}
                        className="mx-6 mb-6 inline-flex h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-extrabold text-primary-foreground hover:bg-primary/90"
                    >
                        Got it
                    </button>
                </ModalContent>
            </Modal>

            {needRefresh && (
                <aside className="pwa-update-toast" role="status" aria-live="polite">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                        <RefreshCw className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-extrabold text-foreground">Update ready</p>
                        <p className="mt-0.5 text-xs leading-4 text-muted-foreground">
                            {reloadBlocked ? 'Finish or close your draft before reloading.' : 'Reload for the newest Filmee experience.'}
                        </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                        <button type="button" onClick={deferUpdate} className="h-11 rounded-xl px-3 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">Later</button>
                        <button type="button" onClick={reloadUpdate} disabled={reloadBlocked} className="h-11 rounded-xl bg-primary px-3 text-xs font-extrabold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-55">Reload</button>
                    </div>
                </aside>
            )}

            {offlineReady && !needRefresh && (
                <aside className="pwa-ready-toast" role="status" aria-live="polite">
                    <Download className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="min-w-0 flex-1 text-sm font-semibold">
                        Filmee can open offline. Saved Home activity remains available; live updates need a connection.
                    </span>
                    <button type="button" onClick={() => setOfflineReady(false)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted" aria-label="Dismiss message">
                        <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                </aside>
            )}
        </PwaContext.Provider>
    );
}

export function usePwa() {
    const context = useContext(PwaContext);
    if (!context) throw new Error('usePwa must be used within PwaProvider');
    return context;
}

export function StandaloneHistoryFallback() {
    const location = useLocation();
    const { isStandalone } = usePwa();

    useEffect(() => {
        if (!isStandalone) return;
        if (/^\/(?:$|home(?:\/|$)|login(?:\/|$)|signup(?:\/|$)|welcome(?:\/|$)|reset-password(?:\/|$))/.test(location.pathname)) {
            return;
        }

        try {
            const guardKey = 'filmee:standalone-home-history';
            const historyIndex = Number(window.history.state?.idx ?? 0);
            if (sessionStorage.getItem(guardKey) || historyIndex > 0) return;

            const currentUrl = `${location.pathname}${location.search}${location.hash}`;
            const currentState = window.history.state || {};
            window.history.replaceState({ ...currentState, idx: 0 }, '', '/home');
            window.history.pushState({ ...currentState, idx: 1, key: `filmee-${Date.now()}` }, '', currentUrl);
            sessionStorage.setItem(guardKey, 'true');
        } catch {
            // Restricted browser sessions retain the platform's standard Back behavior.
        }
    }, [isStandalone, location.hash, location.pathname, location.search]);

    return null;
}

export function PwaInstallPromotion() {
    const { user } = useAuth();
    const location = useLocation();
    const { installIssue, installState, isStandalone, requestInstall } = usePwa();
    const [homeReady, setHomeReady] = useState(false);
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const handlePageReady = (event: Event) => {
            const customEvent = event as CustomEvent<{ page?: string }>;
            if (customEvent.detail?.page === 'home') setHomeReady(true);
        };
        window.addEventListener('filmee:page-ready', handlePageReady);
        return () => window.removeEventListener('filmee:page-ready', handlePageReady);
    }, []);

    useEffect(() => {
        if (location.pathname !== '/home') {
            setVisible(false);
            setHomeReady(false);
        }
    }, [location.pathname]);

    useEffect(() => {
        if (!user || isStandalone || installState === 'installed' || (installState === 'unsupported' && !installIssue)) {
            setVisible(false);
            return;
        }

        let sessionCount = 0;
        try {
            const sessionKey = `filmee:pwa-session-counted:${user.id}`;
            const countKey = `filmee:pwa-session-count:${user.id}`;
            if (!sessionStorage.getItem(sessionKey)) {
                sessionCount = Number.parseInt(localStorage.getItem(countKey) || '0', 10) + 1;
                localStorage.setItem(countKey, String(sessionCount));
                sessionStorage.setItem(sessionKey, 'true');
            } else {
                sessionCount = Number.parseInt(localStorage.getItem(countKey) || '0', 10);
            }

            const snoozedUntil = Number.parseInt(localStorage.getItem(`filmee:pwa-snoozed-until:${user.id}`) || '0', 10);
            if (location.pathname === '/home' && homeReady && sessionCount >= 2 && Date.now() >= snoozedUntil) {
                setVisible((current) => {
                    if (!current) emitPwaEvent('install_prompt', { source: 'home' });
                    return true;
                });
            }
        } catch {
            // Storage-restricted browsers still expose installation through Profile settings.
        }
    }, [homeReady, installIssue, installState, isStandalone, location.pathname, user]);

    const dismiss = () => {
        if (user) {
            try {
                localStorage.setItem(`filmee:pwa-snoozed-until:${user.id}`, String(Date.now() + INSTALL_SNOOZE_MS));
            } catch {
                // Dismiss for this render when storage is unavailable.
            }
        }
        setVisible(false);
        emitPwaEvent('install_dismissed', { snoozeDays: 14 });
    };

    if (!visible) return null;

    return (
        <aside className="pwa-install-promotion" aria-labelledby="pwa-install-title">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#0d1628] text-violet-300 shadow-inner ring-1 ring-white/10">
                {installIssue
                    ? <ShieldAlert className="h-6 w-6 text-amber-300" aria-hidden="true" />
                    : <Smartphone className="h-6 w-6" aria-hidden="true" />}
            </span>
            <div className="min-w-0 flex-1">
                <p id="pwa-install-title" className="text-sm font-extrabold text-foreground">
                    {installIssue ? 'This address creates a browser shortcut' : 'Put Filmee on your Home Screen'}
                </p>
                <p className="mt-0.5 text-xs leading-4 text-muted-foreground">
                    {installIssue
                        ? 'Open the Filmee website, then add it to your home screen.'
                        : 'Tap the Filmee icon to open it. Your saved Home activity is available offline.'}
                </p>
                <div className="mt-3 flex items-center gap-2">
                    <button type="button" onClick={() => void requestInstall()} className="h-11 rounded-xl bg-primary px-4 text-xs font-extrabold text-primary-foreground hover:bg-primary/90">
                        {installIssue ? 'See correct setup' : installState === 'ios-instructions' ? 'Show me how' : 'Install Filmee'}
                    </button>
                    <button type="button" onClick={dismiss} className="h-11 rounded-xl px-3 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">Not now</button>
                </div>
            </div>
            <button type="button" onClick={dismiss} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Dismiss install suggestion">
                <X className="h-4 w-4" aria-hidden="true" />
            </button>
        </aside>
    );
}
