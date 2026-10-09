import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Compass, DollarSign, Search, Smartphone, Sparkles, X } from 'lucide-react';
import { Button } from './ui';
import { usePwa } from './PwaProvider';
import { PwaInstallInstructions } from './PwaInstallInstructions';
import { insetHomeTourViewport, positionHomeTourCard, type HomeTourRect } from '../utils/homeTour';

type TourStep = {
    anchor?: string;
    eyebrow: string;
    title: string;
    description: string;
    placement: 'above' | 'below';
    icon: typeof Search;
};

const STEPS: TourStep[] = [
    {
        anchor: 'search',
        eyebrow: 'Find your next watch',
        title: 'Search films, series, and people',
        description: 'Search any title here. Type @ before a name to find a member or a person from the cast.',
        placement: 'below',
        icon: Search,
    },
    {
        anchor: 'popular',
        eyebrow: 'What is buzzing',
        title: 'Popular keeps you in the loop',
        description: 'Open Popular for new releases, the titles everyone is watching, and what is coming soon.',
        placement: 'above',
        icon: Compass,
    },
    {
        anchor: 'compose',
        eyebrow: 'Join the conversation',
        title: 'Start with a Dialog or Review',
        description: 'Tap Create to share a quick Dialog with the community, or choose Review to rate a film or series.',
        placement: 'above',
        icon: Sparkles,
    },
    {
        anchor: 'box-office',
        eyebrow: 'Follow the numbers',
        title: 'Explore Box Office',
        description: 'Tap the Box Office icon to track film collections, explore day-wise India Net figures, and check available advance bookings.',
        placement: 'below',
        icon: DollarSign,
    },
    {
        anchor: 'home',
        eyebrow: 'Your cinema club',
        title: 'This is your home feed',
        description: 'Follow the conversations, save films for later, and tap any review to read the full take.',
        placement: 'above',
        icon: Sparkles,
    },
    {
        eyebrow: 'Filmee on your phone',
        title: 'Add Filmee to your home screen',
        description: 'Your cinema club, one tap away. Add Filmee to your home screen with these steps.',
        placement: 'below',
        icon: Smartphone,
    },
];

const readViewport = (safeAreaProbe?: HTMLElement | null): HomeTourRect => {
    const viewport = {
        top: window.visualViewport?.offsetTop ?? 0,
        left: window.visualViewport?.offsetLeft ?? 0,
        width: window.visualViewport?.width ?? window.innerWidth,
        height: window.visualViewport?.height ?? window.innerHeight,
    };
    if (!safeAreaProbe) return viewport;
    const style = window.getComputedStyle(safeAreaProbe);
    return insetHomeTourViewport(viewport, {
        top: Number.parseFloat(style.paddingTop) || 0,
        right: Number.parseFloat(style.paddingRight) || 0,
        bottom: Number.parseFloat(style.paddingBottom) || 0,
        left: Number.parseFloat(style.paddingLeft) || 0,
    });
};

export function HomeTour({ onFinish }: { onFinish: () => void }) {
    const { installState, isStandalone, requestInstall, acknowledgeInstallHelp } = usePwa();
    const [installError, setInstallError] = useState('');
    const [installPending, setInstallPending] = useState(false);
    const [stepIndex, setStepIndex] = useState(0);
    const [anchorRect, setAnchorRect] = useState<HomeTourRect | null>(null);
    const [viewport, setViewport] = useState(() => readViewport());
    const [cardHeight, setCardHeight] = useState(280);
    const panelRef = useRef<HTMLElement>(null);
    const safeAreaProbeRef = useRef<HTMLDivElement>(null);
    const step = STEPS[stepIndex];
    const isLastStep = stepIndex === STEPS.length - 1;
    const isInstalled = isStandalone || installState === 'installed';
    const finish = () => {
        if (isLastStep) acknowledgeInstallHelp();
        onFinish();
    };
    const Icon = step.icon;
    // Leave room around the installation guide instead of turning it into a full-screen sheet.
    const position = positionHomeTourCard(anchorRect, cardHeight, viewport, step.placement, isLastStep ? Math.min(600, viewport.height * 0.82) : undefined);

    useLayoutEffect(() => {
        let observedAnchor: HTMLElement | null = null;
        const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => updateAnchor());
        const updateAnchor = () => {
            setViewport(readViewport(safeAreaProbeRef.current));
            const anchor = step.anchor
                ? Array.from(document.querySelectorAll<HTMLElement>(`[data-home-tour-anchor="${step.anchor}"]`)).find((element) => {
                    const rect = element.getBoundingClientRect();
                    return rect.width > 0 && rect.height > 0 && window.getComputedStyle(element).visibility !== 'hidden';
                }) ?? null
                : null;
            if (observedAnchor !== anchor) {
                if (observedAnchor) resizeObserver?.unobserve(observedAnchor);
                observedAnchor = anchor;
                if (anchor) resizeObserver?.observe(anchor);
            }
            const rect = anchor?.getBoundingClientRect();
            setAnchorRect(rect ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height } : null);
            if (panelRef.current) setCardHeight(panelRef.current.getBoundingClientRect().height);
        };
        updateAnchor();
        if (observedAnchor) {
            const rect = (observedAnchor as HTMLElement).getBoundingClientRect();
            const visible = readViewport(safeAreaProbeRef.current);
            if (rect.top < visible.top + 12 || rect.bottom > visible.top + visible.height - 12) {
                (observedAnchor as HTMLElement).scrollIntoView({ block: 'center', behavior: 'instant' });
                updateAnchor();
            }
        }
        if (panelRef.current) resizeObserver?.observe(panelRef.current);
        // Home's marquee can finish loading while the tour is already open.
        const mutationObserver = new MutationObserver(updateAnchor);
        mutationObserver.observe(document.body, { childList: true, subtree: true });
        window.addEventListener('resize', updateAnchor);
        window.addEventListener('scroll', updateAnchor, true);
        window.visualViewport?.addEventListener('resize', updateAnchor);
        window.visualViewport?.addEventListener('scroll', updateAnchor);
        return () => {
            resizeObserver?.disconnect();
            mutationObserver.disconnect();
            window.removeEventListener('resize', updateAnchor);
            window.removeEventListener('scroll', updateAnchor, true);
            window.visualViewport?.removeEventListener('resize', updateAnchor);
            window.visualViewport?.removeEventListener('scroll', updateAnchor);
        };
    }, [step.anchor]);

    useEffect(() => {
        const previousFocus = document.activeElement as HTMLElement | null;
        return () => previousFocus?.focus({ preventScroll: true });
    }, []);

    useEffect(() => {
        panelRef.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    }, [stepIndex]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                if (isLastStep) acknowledgeInstallHelp();
                onFinish();
            }
            if (event.key !== 'Tab') return;
            const buttons = Array.from(panelRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
            const first = buttons[0];
            const last = buttons[buttons.length - 1];
            const focusInPanel = panelRef.current?.contains(document.activeElement);
            const isHeading = document.activeElement?.tagName === 'H2';
            if (!focusInPanel || (event.shiftKey && (document.activeElement === first || isHeading))) {
                event.preventDefault();
                (event.shiftKey ? last : first)?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [onFinish, isLastStep, acknowledgeInstallHelp]);

    const goNext = () => {
        if (!isLastStep) {
            setStepIndex((current) => current + 1);
            return;
        }
        finish();
    };
    const install = async () => {
        if (installPending) return;
        setInstallPending(true); setInstallError('');
        try { await requestInstall(); }
        catch { setInstallError('Use the steps below to add Filmee from your browser menu.'); }
        finally { setInstallPending(false); }
    };
    const pointerOffset = anchorRect
        ? Math.max(20, Math.min(position.width - 28, anchorRect.left + anchorRect.width / 2 - position.left - 8))
        : 0;

    return (
        <div className="fixed inset-0 z-[calc(var(--z-toast)+20)]" role="dialog" aria-modal="true" aria-labelledby="home-tour-title" aria-describedby="home-tour-description" data-home-tour-step={step.anchor ?? 'install'}>
            <div ref={safeAreaProbeRef} className="pointer-events-none invisible fixed h-0 w-0" style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)', paddingLeft: 'env(safe-area-inset-left, 0px)' }} aria-hidden="true" data-home-tour-safe-area />
            {anchorRect ? (
                <div
                    className="pointer-events-none fixed rounded-2xl border-2 border-cinema-cyan bg-cinema-cyan/10 shadow-[0_0_0_9999px_rgba(3,6,14,0.72),0_0_0_5px_rgba(34,211,238,0.16)]"
                    style={{ top: anchorRect.top - 6, left: anchorRect.left - 6, width: anchorRect.width + 12, height: anchorRect.height + 12 }}
                    data-home-tour-spotlight={step.anchor}
                    aria-hidden="true"
                />
            ) : <div className="absolute inset-0 bg-[#03060e]/75" aria-hidden="true" />}
            <section ref={panelRef} className="fixed flex flex-col rounded-[1.35rem] border border-border bg-card text-foreground shadow-[0_24px_72px_rgba(0,0,0,0.48)] backdrop-blur-xl" style={{ top: position.top, left: position.left, width: position.width, maxHeight: position.maxHeight }} data-home-tour-card>
                {anchorRect && position.placement !== 'center' && (
                    <span className={`absolute h-3.5 w-3.5 rotate-45 border-border bg-card ${position.placement === 'above' ? '-bottom-[7px] border-b border-r' : position.placement === 'below' ? '-top-[7px] border-l border-t' : '-left-[7px] border-b border-l'}`} style={position.placement === 'right' ? { top: Math.max(20, Math.min(cardHeight - 28, anchorRect.top + anchorRect.height / 2 - position.top - 8)) } : { left: pointerOffset }} data-home-tour-pointer aria-hidden="true" />
                )}
                <div className="shrink-0 px-5 pt-4" data-home-tour-header>
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-2 text-cyan-700 dark:text-cinema-cyan">
                            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span className="text-[10px] font-black uppercase tracking-[0.16em]">{step.eyebrow}</span>
                        </div>
                        <button type="button" onClick={finish} className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-foreground/80 hover:bg-muted hover:text-foreground" aria-label="Skip app tour">
                            <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                    </div>
                </div>
                <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-4" style={{ WebkitOverflowScrolling: 'touch' }} data-home-tour-content>
                    <h2 id="home-tour-title" tabIndex={-1} className="mt-3 text-xl font-extrabold tracking-[-0.035em] outline-none">{step.title}</h2>
                    <p id="home-tour-description" className="mt-2 text-sm leading-6 text-foreground/80">{step.description}</p>
                    {isLastStep && <>
                        {isInstalled && <p className="mt-2 text-xs leading-5 text-muted-foreground">You’re using the app already. Here’s how to add Filmee on another phone.</p>}
                        <PwaInstallInstructions compact />
                        <p className="mt-3 text-xs leading-5 text-muted-foreground">Your choice: install now or keep using Filmee in your browser. Find these steps anytime in Settings.</p>
                        {installState === 'prompt-ready' && !isInstalled && <Button type="button" disabled={installPending} onClick={() => void install()} className="mt-3 min-h-11 w-full rounded-xl">{installPending ? 'Opening install…' : 'Install Filmee'}</Button>}
                        {installError && <p role="alert" className="mt-2 text-xs text-muted-foreground">{installError}</p>}
                    </>}
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-5 pb-4 pt-2" data-home-tour-actions>
                    <span className="text-xs font-bold text-muted-foreground">{stepIndex + 1} of {STEPS.length}</span>
                    <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
                        <button type="button" onClick={finish} className="min-h-11 rounded-xl px-2 text-xs font-extrabold text-foreground/80 hover:bg-muted hover:text-foreground">{isLastStep ? 'Not now' : 'Skip'}</button>
                        <Button type="button" onClick={goNext} className="min-h-11 rounded-xl px-3 text-xs font-extrabold">
                            {isLastStep ? 'Start exploring' : 'Next'} <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
                        </Button>
                    </div>
                </div>
            </section>
        </div>
    );
}
