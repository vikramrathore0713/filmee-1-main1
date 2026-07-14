import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, WifiOff, X } from 'lucide-react';
import { Modal, ModalContent } from './ui';

export type AppToastTone = 'info' | 'success' | 'error';
export interface AppConfirmOptions {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel?: string;
    tone?: 'default' | 'destructive';
}

type PendingAppConfirm = AppConfirmOptions & { resolve: (accepted: boolean) => void };

interface NetworkContextValue {
    isOnline: boolean;
    /** Unix timestamp that changes whenever a disconnected session reconnects. */
    reconnectedAt: number | null;
    requireOnline: (message?: string) => boolean;
}

const NetworkContext = createContext<NetworkContextValue | null>(null);

const WRITE_ACTION_PATTERN = /^(?:like|unlike|follow|unfollow|repost|undo repost|post|publish|submit|upload|save|delete|sync|send|update|remove|add to|mark as|notify me)/i;
const DEFAULT_BLOCKED_MESSAGE = "You're offline. This action will be available when you reconnect.";

export function showAppToast(message: string, tone: AppToastTone = 'info') {
    window.dispatchEvent(new CustomEvent('filmee:app-toast', { detail: { message, tone } }));
}

export function showAppConfirm(options: AppConfirmOptions): Promise<boolean> {
    return new Promise((resolve) => {
        window.dispatchEvent(new CustomEvent<PendingAppConfirm>('filmee:app-confirm', {
            detail: { ...options, resolve },
        }));
    });
}

function announceBlockedAction(message = DEFAULT_BLOCKED_MESSAGE) {
    window.dispatchEvent(new CustomEvent<string>('filmee:offline-write-blocked', { detail: message }));
}

function shouldBlockButton(target: Element) {
    const control = target.closest<HTMLElement>('button, [role="button"], input[type="file"]');
    if (!control || control.dataset.offlineAllowed === 'true') return false;

    if (control instanceof HTMLInputElement && control.type === 'file') return true;

    const label = [
        control.getAttribute('aria-label'),
        control.getAttribute('title'),
        control.textContent,
    ].filter(Boolean).join(' ').trim();

    return WRITE_ACTION_PATTERN.test(label);
}

export function NetworkProvider({ children }: { children: React.ReactNode }) {
    const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine);
    const [reconnectedAt, setReconnectedAt] = useState<number | null>(null);
    const hasDisconnectedRef = useRef(!isOnline);

    useEffect(() => {
        document.documentElement.dataset.network = isOnline ? 'online' : 'offline';
        return () => {
            delete document.documentElement.dataset.network;
        };
    }, [isOnline]);

    useEffect(() => {
        const handleOffline = () => {
            hasDisconnectedRef.current = true;
            setIsOnline(false);
            window.dispatchEvent(new CustomEvent('filmee:pwa-event', { detail: { name: 'offline', params: {} } }));
        };

        const handleOnline = () => {
            setIsOnline(true);
            if (hasDisconnectedRef.current) {
                hasDisconnectedRef.current = false;
                const restoredAt = Date.now();
                setReconnectedAt(restoredAt);
                window.dispatchEvent(new CustomEvent('filmee:network-restored', { detail: { restoredAt } }));
                window.dispatchEvent(new CustomEvent('filmee:pwa-event', { detail: { name: 'online', params: {} } }));
            }
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    useEffect(() => {
        if (isOnline) return;

        const markOfflineControls = () => {
            document.querySelectorAll<HTMLElement>('button, [role="button"], input[type="file"]').forEach((control) => {
                if (!shouldBlockButton(control) || control.dataset.offlineDisabled === 'true') return;
                control.dataset.offlineDisabled = 'true';
                control.dataset.previousAriaDisabled = control.getAttribute('aria-disabled') ?? '__none__';
                control.setAttribute('aria-disabled', 'true');
            });
        };

        const restoreOfflineControls = () => {
            document.querySelectorAll<HTMLElement>('[data-offline-disabled="true"]').forEach((control) => {
                const previous = control.dataset.previousAriaDisabled;
                if (previous && previous !== '__none__') control.setAttribute('aria-disabled', previous);
                else control.removeAttribute('aria-disabled');
                delete control.dataset.previousAriaDisabled;
                delete control.dataset.offlineDisabled;
            });
        };

        const blockSubmit = (event: SubmitEvent) => {
            const form = event.target;
            if (!(form instanceof HTMLFormElement)) return;
            if (form.dataset.offlineAllowed === 'true' || form.getAttribute('role') === 'search') return;

            event.preventDefault();
            event.stopImmediatePropagation();
            announceBlockedAction();
        };

        const blockWriteClick = (event: MouseEvent) => {
            const target = event.target;
            if (!(target instanceof Element) || !shouldBlockButton(target)) return;

            event.preventDefault();
            event.stopImmediatePropagation();
            announceBlockedAction();
        };

        document.addEventListener('submit', blockSubmit, true);
        document.addEventListener('click', blockWriteClick, true);
        markOfflineControls();
        const observer = new MutationObserver(markOfflineControls);
        observer.observe(document.body, { childList: true, subtree: true });
        return () => {
            observer.disconnect();
            document.removeEventListener('submit', blockSubmit, true);
            document.removeEventListener('click', blockWriteClick, true);
            restoreOfflineControls();
        };
    }, [isOnline]);

    const requireOnline = useCallback((message?: string) => {
        if (navigator.onLine) return true;
        announceBlockedAction(message);
        return false;
    }, []);

    const value = useMemo<NetworkContextValue>(() => ({
        isOnline,
        reconnectedAt,
        requireOnline,
    }), [isOnline, reconnectedAt, requireOnline]);

    return <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>;
}

export function useNetwork() {
    const context = useContext(NetworkContext);
    if (!context) throw new Error('useNetwork must be used within NetworkProvider');
    return context;
}

export function NetworkStatus() {
    const { isOnline } = useNetwork();
    const [toast, setToast] = useState<{
        id: number;
        message: string;
        tone: AppToastTone | 'offline' | 'online';
    } | null>(null);
    const [confirmation, setConfirmation] = useState<PendingAppConfirm | null>(null);

    useEffect(() => {
        let timer: number | undefined;

        const showBlocked = (event: Event) => {
            const customEvent = event as CustomEvent<string>;
            const next = { id: Date.now(), message: customEvent.detail || DEFAULT_BLOCKED_MESSAGE, tone: 'offline' as const };
            setToast(next);
            window.clearTimeout(timer);
            timer = window.setTimeout(() => setToast((current) => current?.id === next.id ? null : current), 3500);
        };

        const showRestored = () => {
            const next = { id: Date.now(), message: 'Back online. Refreshing the latest from Filmee...', tone: 'online' as const };
            setToast(next);
            window.clearTimeout(timer);
            timer = window.setTimeout(() => setToast((current) => current?.id === next.id ? null : current), 2600);
        };

        const showMessage = (event: Event) => {
            const customEvent = event as CustomEvent<{ message?: string; tone?: AppToastTone }>;
            if (!customEvent.detail?.message) return;
            const next = {
                id: Date.now(),
                message: customEvent.detail.message,
                tone: customEvent.detail.tone || 'info',
            };
            setToast(next);
            window.clearTimeout(timer);
            timer = window.setTimeout(() => setToast((current) => current?.id === next.id ? null : current), 3200);
        };

        const showConfirmation = (event: Event) => {
            const customEvent = event as CustomEvent<PendingAppConfirm>;
            if (!customEvent.detail?.title || typeof customEvent.detail.resolve !== 'function') return;
            setConfirmation((current) => {
                current?.resolve(false);
                return customEvent.detail;
            });
        };

        window.addEventListener('filmee:offline-write-blocked', showBlocked);
        window.addEventListener('filmee:network-restored', showRestored);
        window.addEventListener('filmee:app-toast', showMessage);
        window.addEventListener('filmee:app-confirm', showConfirmation);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('filmee:offline-write-blocked', showBlocked);
            window.removeEventListener('filmee:network-restored', showRestored);
            window.removeEventListener('filmee:app-toast', showMessage);
            window.removeEventListener('filmee:app-confirm', showConfirmation);
        };
    }, []);

    const answerConfirmation = (accepted: boolean) => {
        setConfirmation((current) => {
            current?.resolve(accepted);
            return null;
        });
    };

    return (
        <>
            {!isOnline && (
                <div
                    className="network-offline-banner"
                    role="status"
                    aria-live="polite"
                >
                    <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                    Offline - recent content is read-only
                </div>
            )}

            {toast && (
                <div
                    className="network-status-toast"
                    role={toast.tone === 'offline' || toast.tone === 'error' ? 'alert' : 'status'}
                    aria-live={toast.tone === 'offline' || toast.tone === 'error' ? 'assertive' : 'polite'}
                >
                    <span
                        className={toast.tone === 'online' || toast.tone === 'success'
                            ? 'text-emerald-400'
                            : toast.tone === 'error'
                                ? 'text-red-400'
                                : toast.tone === 'info'
                                    ? 'text-blue-300'
                                    : 'text-amber-300'}
                        aria-hidden="true"
                    >
                        {toast.tone === 'online' || toast.tone === 'success'
                            ? <CheckCircle2 className="h-5 w-5" />
                            : toast.tone === 'error'
                                ? <AlertCircle className="h-5 w-5" />
                                : toast.tone === 'info'
                                    ? <Info className="h-5 w-5" />
                                    : <WifiOff className="h-5 w-5" />}
                    </span>
                    <span className="min-w-0 flex-1 text-sm font-semibold leading-5">{toast.message}</span>
                    <button
                        type="button"
                        onClick={() => setToast(null)}
                        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-300 hover:bg-white/10 hover:text-white"
                        aria-label="Dismiss message"
                        data-offline-allowed="true"
                    >
                        <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>
            )}

            <Modal
                isOpen={Boolean(confirmation)}
                onClose={() => answerConfirmation(false)}
                className="w-full max-w-sm"
                ariaLabel={confirmation?.title || 'Confirm action'}
            >
                <ModalContent className="border-border bg-card p-0" onClose={() => answerConfirmation(false)}>
                    <div className="p-6 pb-4">
                        <span className={`grid h-11 w-11 place-items-center rounded-2xl ${confirmation?.tone === 'destructive' ? 'bg-red-500/12 text-red-500' : 'bg-primary/12 text-primary'}`}>
                            <AlertCircle className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <h2 className="mt-5 pr-10 text-xl font-extrabold tracking-tight text-foreground">{confirmation?.title}</h2>
                        <p className="mt-2 text-sm leading-6 text-muted-foreground">{confirmation?.message}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 border-t border-border p-4">
                        <button
                            type="button"
                            onClick={() => answerConfirmation(false)}
                            className="h-11 rounded-xl border border-border bg-surface px-4 text-sm font-bold text-foreground hover:bg-muted"
                        >
                            {confirmation?.cancelLabel || 'Cancel'}
                        </button>
                        <button
                            type="button"
                            onClick={() => answerConfirmation(true)}
                            className={`h-11 rounded-xl px-4 text-sm font-extrabold text-white ${confirmation?.tone === 'destructive' ? 'bg-red-500 hover:bg-red-500/90' : 'bg-primary hover:bg-primary/90'}`}
                        >
                            {confirmation?.confirmLabel}
                        </button>
                    </div>
                </ModalContent>
            </Modal>
        </>
    );
}
