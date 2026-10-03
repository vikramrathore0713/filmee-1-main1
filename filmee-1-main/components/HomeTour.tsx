import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Compass, Projector, Search, Smartphone, Sparkles, X } from 'lucide-react';
import { Button } from './ui';
import { usePwa } from './PwaProvider';
import { positionHomeTourCard, type HomeTourRect } from '../utils/homeTour';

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
        anchor: 'experience',
        eyebrow: 'Make your next cinema trip count',
        title: 'Find the best way to watch',
        description: 'Experience is your weekly cinema guide. Check the best screen and sound format for each film before booking your tickets.',
        placement: 'below',
        icon: Projector,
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
        description: 'Keep your cinema club a tap away. Add Filmee as an app on your phone and open it straight from your home screen.',
        placement: 'below',
        icon: Smartphone,
    },
];

const readViewport = (): HomeTourRect => ({
    top: window.visualViewport?.offsetTop ?? 0,
    left: window.visualViewport?.offsetLeft ?? 0,
    width: window.visualViewport?.width ?? window.innerWidth,
    height: window.visualViewport?.height ?? window.innerHeight,
});

export function HomeTour({ onFinish }: { onFinish: () => void }) {
    const { installState, isStandalone, requestInstall, showInstallHelp } = usePwa();
    const [stepIndex, setStepIndex] = useState(0);
    const [anchorRect, setAnchorRect] = useState<HomeTourRect | null>(null);
    const [viewport, setViewport] = useState(readViewport);
    const [cardHeight, setCardHeight] = useState(280);
    const panelRef = useRef<HTMLElement>(null);
    const step = STEPS[stepIndex];
    const isLastStep = stepIndex === STEPS.length - 1;
    const isInstalled = isStandalone || installState === 'installed';
    const Icon = step.icon;
    const position = positionHomeTourCard(anchorRect, cardHeight, viewport, step.placement);

    useLayoutEffect(() => {
        let observedAnchor: HTMLElement | null = null;
        const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => updateAnchor());
        const updateAnchor = () => {
            setViewport(readViewport());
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
            const visible = readViewport();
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
            if (event.key === 'Escape') onFinish();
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
    }, [onFinish]);

    const goNext = () => {
        if (!isLastStep) return setStepIndex((current) => current + 1);
        if (isInstalled) return onFinish();
        // Invoke the native prompt within the tap handler so the browser retains user activation.
        void requestInstall().catch(showInstallHelp);
        onFinish();
    };
    const pointerOffset = anchorRect
        ? Math.max(20, Math.min(position.width - 28, anchorRect.left + anchorRect.width / 2 - position.left - 8))
        : 0;

    return (
        <div className="fixed inset-0 z-[calc(var(--z-toast)+20)]" role="dialog" aria-modal="true" aria-labelledby="home-tour-title" aria-describedby="home-tour-description" data-home-tour-step={step.anchor ?? 'install'}>
            {anchorRect ? (
                <div
                    className="pointer-events-none fixed rounded-2xl border-2 border-cinema-cyan bg-cinema-cyan/10 shadow-[0_0_0_9999px_rgba(3,6,14,0.72),0_0_0_5px_rgba(34,211,238,0.16)]"
                    style={{ top: anchorRect.top - 6, left: anchorRect.left - 6, width: anchorRect.width + 12, height: anchorRect.height + 12 }}
                    data-home-tour-spotlight={step.anchor}
                    aria-hidden="true"
                />
            ) : <div className="absolute inset-0 bg-[#03060e]/75" aria-hidden="true" />}
            <section ref={panelRef} className="fixed rounded-[1.35rem] border border-border bg-card text-foreground shadow-[0_24px_72px_rgba(0,0,0,0.48)] backdrop-blur-xl" style={{ top: position.top, left: position.left, width: position.width }} data-home-tour-card>
                {anchorRect && position.placement !== 'center' && (
                    <span className={`absolute h-3.5 w-3.5 rotate-45 border-border bg-card ${position.placement === 'above' ? '-bottom-[7px] border-b border-r' : position.placement === 'below' ? '-top-[7px] border-l border-t' : '-left-[7px] border-b border-l'}`} style={position.placement === 'right' ? { top: Math.max(20, Math.min(cardHeight - 28, anchorRect.top + anchorRect.height / 2 - position.top - 8)) } : { left: pointerOffset }} data-home-tour-pointer aria-hidden="true" />
                )}
                <div className="overflow-y-auto overscroll-contain p-5" style={{ maxHeight: position.maxHeight }}>
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-2 text-cyan-700 dark:text-cinema-cyan">
                            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span className="text-[10px] font-black uppercase tracking-[0.16em]">{step.eyebrow}</span>
                        </div>
                        <button type="button" onClick={onFinish} className="-mr-2 -mt-2 grid h-10 w-10 shrink-0 place-items-center rounded-full text-foreground/80 hover:bg-muted hover:text-foreground" aria-label="Skip app tour">
                            <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                    </div>
                    <h2 id="home-tour-title" tabIndex={-1} className="mt-3 text-xl font-extrabold tracking-[-0.035em] outline-none">{isLastStep && isInstalled ? 'Filmee is ready on your home screen' : step.title}</h2>
                    <p id="home-tour-description" className="mt-2 text-sm leading-6 text-foreground/80">{isLastStep && isInstalled ? 'Open the Filmee icon whenever you want to catch up with your cinema club.' : step.description}</p>
                    {isLastStep && !isInstalled && <p className="mt-3 text-xs leading-5 text-muted-foreground">On iPhone, use Safari’s Share menu and Add to Home Screen. On Android, use Install app or Add to Home screen in your browser menu.</p>}
                    <div className="mt-5 flex items-center justify-between gap-3">
                        <span className="text-xs font-bold text-muted-foreground">{stepIndex + 1} of {STEPS.length}</span>
                        <div className="flex items-center gap-2">
                            <button type="button" onClick={onFinish} className="h-10 rounded-xl px-3 text-xs font-extrabold text-foreground/80 hover:bg-muted hover:text-foreground">{isLastStep ? 'Later' : 'Skip'}</button>
                            <Button type="button" onClick={goNext} className="h-10 rounded-xl px-4 text-xs font-extrabold">
                                {isLastStep ? isInstalled ? 'Start exploring' : 'Add Filmee' : 'Next'} <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
                            </Button>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
}
