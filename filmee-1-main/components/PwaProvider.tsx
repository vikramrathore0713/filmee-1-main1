import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useAuth } from './AuthProvider';
import { Logo } from './Logo';
import { PwaInstallInstructions, isAppleMobileBrowser } from './PwaInstallInstructions';
import { Modal, ModalContent } from './ui';
import { getInstallIssue, type InstallIssue } from '../utils/pwaInstallEnvironment';
import { isStandaloneDisplayMode } from '../utils/pwaLaunch';
import { canApplyBrowserUpdate, hasBlockingUpdateWork, reloadPwaPage } from '../utils/pwaUpdate';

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
    showHomeInstallHelp: (userId: string) => void;
    hideHomeInstallHelp: () => void;
    acknowledgeInstallHelp: () => void;
}

const PwaContext = createContext<PwaContextValue | null>(null);
const installHelpAcknowledgementKey = (userId: string) => `filmee:pwa-install-help-acknowledged:${userId}`;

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
    const { user, loading: authLoading } = useAuth();
    const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
    const acknowledgedHelpUsersRef = useRef(new Set<string>());
    const [installState, setInstallState] = useState<InstallState>(initialInstallState);
    const [isStandalone, setIsStandalone] = useState(isStandaloneDisplayMode);
    const [help, setHelp] = useState<{ source: 'manual' | 'home'; userId?: string } | null>(null);
    const [reloadBlocked, setReloadBlocked] = useState(false);
    const [applyingUpdate, setApplyingUpdate] = useState(false);
    const [updateFailed, setUpdateFailed] = useState(false);
    const applyingUpdateRef = useRef(false);
    const automaticUpdateRef = useRef(false);
    const updateAttemptRef = useRef(0);
    const updateTimerRef = useRef<number | null>(null);
    const finishUpdateRef = useRef<() => void>(() => {});
    const [serviceWorkerRegistration, setServiceWorkerRegistration] = useState<ServiceWorkerRegistration | null>(null);
    const installIssue = useMemo(getInstallIssue, []);

    const {
        needRefresh: [needRefresh, setNeedRefresh],
        updateServiceWorker,
    } = useRegisterSW({
        immediate: import.meta.env.PROD,
        onNeedReload() {
            finishUpdateRef.current();
        },
        onRegisteredSW(_swUrl, registration) {
            if (registration) {
                setServiceWorkerRegistration(registration);
            }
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
                .catch(() => {})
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
            setHelp(null);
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

    const showInstallHelp = useCallback(() => {
        if (installState !== 'installed') {
            setHelp((current) => current?.source === 'home' ? current : { source: 'manual' });
            emitPwaEvent('install_prompt', { source: 'settings', installState });
        }
    }, [installState]);

    const showHomeInstallHelp = useCallback((userId: string) => {
        if (isStandalone || installState === 'installed' || acknowledgedHelpUsersRef.current.has(userId)) {
            setHelp((current) => current?.source === 'home' ? null : current);
            return;
        }
        try {
            if (localStorage.getItem(installHelpAcknowledgementKey(userId)) === 'true') {
                setHelp((current) => current?.source === 'home' ? null : current);
                return;
            }
        } catch {
            // The in-memory acknowledgement still works when storage is unavailable.
        }
        setHelp((current) => current?.source === 'home' && current.userId === userId
            ? current
            : { source: 'home', userId });
    }, [installState, isStandalone]);

    const hideHomeInstallHelp = useCallback(() => {
        setHelp((current) => current?.source === 'home' ? null : current);
    }, []);

    const closeInstallHelp = () => {
        setHelp((current) => current?.source === 'home' ? current : null);
    };

    const acknowledgeInstallHelp = useCallback(() => {
        const userId = help?.userId || user?.id;
        if (userId) {
            acknowledgedHelpUsersRef.current.add(userId);
            try {
                localStorage.setItem(installHelpAcknowledgementKey(userId), 'true');
            } catch {
                // Do not prevent dismissal when the browser blocks local storage.
            }
        }
        setHelp(null);
        emitPwaEvent('install_help_acknowledged', { source: help?.source });
    }, [help, user?.id]);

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

    const clearUpdateTimer = useCallback(() => {
        if (updateTimerRef.current !== null) window.clearTimeout(updateTimerRef.current);
        updateTimerRef.current = null;
    }, []);

    const finishUpdate = useCallback(() => {
        if (!applyingUpdateRef.current) return;
        applyingUpdateRef.current = false;
        clearUpdateTimer();
        setApplyingUpdate(false);
        // A user can start writing while the worker is activating.
        if (authLoading || hasBlockingUpdateWork() || (automaticUpdateRef.current && !canApplyBrowserUpdate())) {
            setReloadBlocked(true);
            return;
        }
        setNeedRefresh(false);
        setReloadBlocked(false);
        setUpdateFailed(false);
        emitPwaEvent('updated');
        reloadPwaPage();
    }, [authLoading, clearUpdateTimer, setNeedRefresh]);
    finishUpdateRef.current = finishUpdate;

    const reloadUpdate = useCallback((automatic = false) => {
        if (applyingUpdateRef.current) return;
        if (authLoading || hasBlockingUpdateWork()) {
            setReloadBlocked(true);
            return;
        }
        applyingUpdateRef.current = true;
        automaticUpdateRef.current = automatic;
        const attempt = ++updateAttemptRef.current;
        setApplyingUpdate(true);
        setReloadBlocked(false);
        setUpdateFailed(false);
        const controller = navigator.serviceWorker?.controller;
        const alreadyActive = () => Boolean(serviceWorkerRegistration?.active
            && !serviceWorkerRegistration.waiting && !serviceWorkerRegistration.installing
            && navigator.serviceWorker?.controller === serviceWorkerRegistration.active);
        const fail = () => {
            if (!applyingUpdateRef.current || updateAttemptRef.current !== attempt) return;
            applyingUpdateRef.current = false;
            clearUpdateTimer();
            setApplyingUpdate(false);
            setUpdateFailed(true);
        };
        // Another window may have activated the worker after this prompt appeared.
        if (alreadyActive()) {
            finishUpdateRef.current();
            return;
        }
        updateTimerRef.current = window.setTimeout(() => {
            if (alreadyActive() || (navigator.serviceWorker?.controller && navigator.serviceWorker.controller !== controller)) {
                finishUpdateRef.current();
            } else fail();
        }, 8000);
        // Resolving this promise only sends SKIP_WAITING; it does not confirm activation.
        try { void updateServiceWorker(true).catch(fail); } catch { fail(); }
    }, [authLoading, clearUpdateTimer, serviceWorkerRegistration, updateServiceWorker]);

    useEffect(() => {
        const controlled = () => finishUpdateRef.current();
        navigator.serviceWorker?.addEventListener('controllerchange', controlled);
        return () => {
            navigator.serviceWorker?.removeEventListener('controllerchange', controlled);
            applyingUpdateRef.current = false;
            clearUpdateTimer();
        };
    }, [clearUpdateTimer]);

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
        showHomeInstallHelp,
        hideHomeInstallHelp,
        acknowledgeInstallHelp,
    }), [installIssue, installState, isStandalone, requestInstall, showInstallHelp, showHomeInstallHelp, hideHomeInstallHelp, acknowledgeInstallHelp]);

    useEffect(() => {
        if (needRefresh) emitPwaEvent('update_ready');
    }, [needRefresh]);

    useEffect(() => {
        if (!needRefresh || isStandalone || authLoading || applyingUpdate || updateFailed) return;
        let attempted = false;
        let frame: number | null = null;
        const applyWhenSafe = () => {
            frame = null;
            if (attempted || !navigator.onLine || document.visibilityState !== 'visible' || !canApplyBrowserUpdate()) return;
            attempted = true;
            reloadUpdate(true);
        };
        const schedule = () => {
            if (frame === null && !attempted) frame = requestAnimationFrame(applyWhenSafe);
        };
        const observer = new MutationObserver(schedule);
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy', 'hidden', 'inert', 'aria-hidden', 'style'] });
        document.addEventListener('input', schedule);
        document.addEventListener('change', schedule);
        document.addEventListener('focusout', schedule);
        document.addEventListener('visibilitychange', schedule);
        window.addEventListener('pageshow', schedule);
        window.addEventListener('online', schedule);
        schedule();
        return () => {
            if (frame !== null) cancelAnimationFrame(frame);
            observer.disconnect();
            document.removeEventListener('input', schedule);
            document.removeEventListener('change', schedule);
            document.removeEventListener('focusout', schedule);
            document.removeEventListener('visibilitychange', schedule);
            window.removeEventListener('pageshow', schedule);
            window.removeEventListener('online', schedule);
        };
    }, [needRefresh, isStandalone, authLoading, applyingUpdate, updateFailed, reloadBlocked, reloadUpdate]);

    useEffect(() => {
        if (!reloadBlocked || authLoading) return;
        const timer = window.setInterval(() => {
            if (!hasBlockingUpdateWork()) setReloadBlocked(false);
        }, 750);
        return () => window.clearInterval(timer);
    }, [reloadBlocked, authLoading]);

    return (
        <PwaContext.Provider value={value}>
            {children}

            <Modal
                isOpen={help !== null}
                onClose={closeInstallHelp}
                closeDisabled={help?.source === 'home'}
                className="w-full max-w-sm"
                ariaLabel="Install Filmee"
            >
                <ModalContent className="border-border bg-card p-0" onClose={help?.source === 'home' ? undefined : closeInstallHelp}>
                    <div className="min-h-0 overflow-y-auto p-6 pb-5">
                        <Logo compact size="h-11" />
                        <p className="mt-5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-primary">Filmee on your phone</p>
                        <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-foreground">
                            {installIssue ? 'Add Filmee again.' : 'Add Filmee to your phone.'}
                        </h2>
                        <p className="mt-2 text-sm leading-6 text-muted-foreground">
                            {installIssue
                                ? 'Open the Filmee website, then follow these steps.'
                                : 'Keep your films, reviews, and cinema club one tap away. Installation is optional; you can keep using your browser.'}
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

                        <PwaInstallInstructions />
                    </div>
                    <div className="mx-6 mb-6 flex shrink-0 gap-3">
                        <button type="button" onClick={acknowledgeInstallHelp} className="min-h-11 flex-1 rounded-xl text-sm font-bold text-muted-foreground hover:bg-muted">Not now</button>
                        <button
                            type="button"
                            onClick={acknowledgeInstallHelp}
                            className="inline-flex h-11 flex-1 shrink-0 items-center justify-center rounded-xl bg-primary px-4 text-sm font-extrabold text-primary-foreground hover:bg-primary/90"
                        >
                            Got it
                        </button>
                    </div>
                </ModalContent>
            </Modal>

            {needRefresh && (
                <aside className="pwa-update-toast" role="status" aria-label="App update" aria-live="polite">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                        <RefreshCw className={`h-5 w-5${applyingUpdate ? ' motion-safe:animate-spin' : ''}`} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-extrabold text-foreground">{applyingUpdate ? 'Updating…' : 'Update ready'}</p>
                        <p className="mt-0.5 text-xs leading-4 text-muted-foreground">
                            {applyingUpdate ? 'Applying the update…' : reloadBlocked ? 'Finish your current work before reloading.' : updateFailed ? 'The update couldn’t finish. Please try Reload again.' : 'Reload for the newest Filmee experience.'}
                        </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                        <button type="button" onClick={deferUpdate} disabled={applyingUpdate} className="h-11 rounded-xl px-3 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-55">Later</button>
                        <button type="button" onClick={() => reloadUpdate()} disabled={reloadBlocked || applyingUpdate} className="h-11 rounded-xl bg-primary px-3 text-xs font-extrabold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-55">{applyingUpdate ? 'Updating…' : 'Reload'}</button>
                    </div>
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

export function PwaInstallPromotion({ paused = false }: { paused?: boolean }) {
    const { user, loading } = useAuth();
    const location = useLocation();
    const { installState, isStandalone, showHomeInstallHelp, hideHomeInstallHelp } = usePwa();
    const mobileBrowser = isAppleMobileBrowser() || /Android/.test(navigator.userAgent);
    const userId = user?.id;

    useEffect(() => {
        if (paused || loading || !userId || location.pathname !== '/home' || !mobileBrowser || isStandalone || installState === 'installed') {
            hideHomeInstallHelp();
            return;
        }
        showHomeInstallHelp(userId);
    }, [paused, loading, userId, location.pathname, mobileBrowser, isStandalone, installState, showHomeInstallHelp, hideHomeInstallHelp]);

    useEffect(() => hideHomeInstallHelp, [hideHomeInstallHelp]);

    return null;
}
