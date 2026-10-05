import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { ArrowRight, RefreshCw, WifiOff } from 'lucide-react';
import { Logo } from './Logo';
import { debugNavigationLifecycle } from '../utils/navigationLifecycle';

interface Props {
    children: ReactNode;
}

interface State {
    hasError: boolean;
    error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
    public state: State = {
        hasError: false,
        error: null,
    };

    public static getDerivedStateFromError(error: Error): State {
        return { hasError: true, error };
    }

    public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        console.error('[Filmee recovery] Uncaught render error', error, errorInfo);
        window.dispatchEvent(new CustomEvent('filmee:app-error', {
            detail: { name: error.name, message: error.message },
        }));
    }

    public render() {
        if (!this.state.hasError) return this.props.children;

        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        return (
            <main className="safe-screen relative grid min-h-dvh place-items-center overflow-hidden bg-background px-5 text-foreground">
                <div className="pointer-events-none absolute -left-28 top-[-8rem] h-72 w-72 rounded-full bg-violet-600/15 blur-3xl" aria-hidden="true" />
                <div className="pointer-events-none absolute -right-28 bottom-[-9rem] h-80 w-80 rounded-full bg-primary/10 blur-3xl" aria-hidden="true" />

                <section className="relative w-full max-w-md rounded-[1.5rem] border border-border bg-card/95 p-6 shadow-[0_30px_100px_rgba(0,0,0,0.45)] sm:p-8" aria-labelledby="recovery-title">
                    <Logo size="h-9" className="text-base text-foreground" />
                    <div className="mt-7 grid h-12 w-12 place-items-center rounded-2xl border border-border bg-primary/10 text-primary">
                        {offline
                            ? <WifiOff className="h-6 w-6" aria-hidden="true" />
                            : <RefreshCw className="h-6 w-6" aria-hidden="true" />}
                    </div>
                    <p className="mt-5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-primary">Recovery mode</p>
                    <h1 id="recovery-title" className="mt-2 text-2xl font-extrabold tracking-[-0.035em] text-foreground">
                        {offline ? 'Filmee lost its connection.' : 'That scene didn’t load.'}
                    </h1>
                    <p className="mt-3 text-sm leading-6 text-muted-foreground">
                        {offline
                            ? 'Reconnect, then try again. Your account and any saved drafts are still safe.'
                            : 'We hit an unexpected problem while opening this screen. A fresh reload usually fixes it.'}
                    </p>

                    <div className="mt-7 grid gap-3 sm:grid-cols-2">
                        <button
                            type="button"
                            onClick={() => {
                                debugNavigationLifecycle('LOCATION_RELOAD', { source: 'ErrorBoundary:Try again' });
                                window.location.reload();
                            }}
                            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-extrabold text-white shadow-lg shadow-violet-950/30 hover:bg-violet-500"
                        >
                            <RefreshCw className="h-4 w-4" aria-hidden="true" />
                            Try again
                        </button>
                        <a
                            href="/home"
                            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-border bg-muted/40 px-4 text-sm font-bold text-foreground hover:bg-muted"
                        >
                            Go to Home
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </a>
                    </div>
                </section>
            </main>
        );
    }
}
