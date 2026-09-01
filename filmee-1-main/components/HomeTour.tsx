import React, { useEffect, useLayoutEffect, useState } from 'react';
import { ArrowRight, Compass, Search, Sparkles, X } from 'lucide-react';
import { Button } from './ui';

type TourStep = {
    selector: string;
    eyebrow: string;
    title: string;
    description: string;
    placement: 'top' | 'bottom';
};

const STEPS: TourStep[] = [
    {
        selector: '[data-home-tour-anchor="search"]',
        eyebrow: 'Find your next watch',
        title: 'Search films, series, and people',
        description: 'Search any title here. Type @ before a name to find a member or a person from the cast.',
        placement: 'bottom',
    },
    {
        selector: '[data-home-tour-anchor="popular"]',
        eyebrow: 'What is buzzing',
        title: 'Popular keeps you in the loop',
        description: 'Open Popular for the titles everyone is watching and talking about right now.',
        placement: 'bottom',
    },
    {
        selector: '[data-home-tour-anchor="compose"]',
        eyebrow: 'Join the conversation',
        title: 'Start with a Dialog or Review',
        description: 'Use this button to share a quick Dialog with the community, or choose Review to rate a film or series.',
        placement: 'top',
    },
    {
        selector: '[data-home-tour-anchor="home"]',
        eyebrow: 'Your cinema club',
        title: 'This is your home feed',
        description: 'Follow the conversations, save films for later, and tap any review to read the full take.',
        placement: 'bottom',
    },
];

type AnchorRect = Pick<DOMRect, 'top' | 'left' | 'width' | 'height'>;

export function HomeTour({ onFinish }: { onFinish: () => void }) {
    const [stepIndex, setStepIndex] = useState(0);
    const [anchorRect, setAnchorRect] = useState<AnchorRect | null>(null);
    const step = STEPS[stepIndex];
    const isLastStep = stepIndex === STEPS.length - 1;

    useLayoutEffect(() => {
        const updateAnchor = () => {
            const anchor = document.querySelector<HTMLElement>(step.selector);
            if (!anchor) return setAnchorRect(null);
            const rect = anchor.getBoundingClientRect();
            setAnchorRect({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
        };
        updateAnchor();
        window.addEventListener('resize', updateAnchor);
        window.addEventListener('scroll', updateAnchor, true);
        return () => {
            window.removeEventListener('resize', updateAnchor);
            window.removeEventListener('scroll', updateAnchor, true);
        };
    }, [step.selector]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onFinish();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [onFinish]);

    const goNext = () => isLastStep ? onFinish() : setStepIndex((current) => current + 1);

    return (
        <div className="fixed inset-0 z-[calc(var(--z-toast)+20)]" role="dialog" aria-modal="true" aria-labelledby="home-tour-title">
            {anchorRect && (
                <div
                    className="pointer-events-none fixed rounded-2xl border-2 border-cinema-cyan bg-cinema-cyan/10 shadow-[0_0_0_9999px_rgba(3,6,14,0.72),0_0_0_5px_rgba(34,211,238,0.16)]"
                    style={{ top: Math.max(4, anchorRect.top - 6), left: Math.max(4, anchorRect.left - 6), width: anchorRect.width + 12, height: anchorRect.height + 12 }}
                    aria-hidden="true"
                />
            )}
            <section className={`absolute left-3 right-3 mx-auto max-w-sm rounded-[1.35rem] border border-white/15 bg-[#121827]/[0.98] p-5 text-white shadow-[0_24px_72px_rgba(0,0,0,0.48)] backdrop-blur-xl sm:left-auto sm:right-6 ${step.placement === 'top' ? 'top-[calc(env(safe-area-inset-top)+1rem)]' : 'bottom-[calc(var(--app-navigation-inset)+1rem)] sm:bottom-6'}`}>
                <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-2 text-cinema-cyan">
                        {stepIndex === 0 ? <Search className="h-4 w-4" aria-hidden="true" /> : stepIndex === 1 ? <Compass className="h-4 w-4" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
                        <span className="text-[10px] font-black uppercase tracking-[0.16em]">{step.eyebrow}</span>
                    </div>
                    <button type="button" onClick={onFinish} className="-mr-2 -mt-2 grid h-10 w-10 place-items-center rounded-full text-slate-300 hover:bg-white/10 hover:text-white" aria-label="Skip app tour">
                        <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>
                <h2 id="home-tour-title" className="mt-3 text-xl font-extrabold tracking-[-0.035em]">{step.title}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-300">{step.description}</p>
                <div className="mt-5 flex items-center justify-between gap-3">
                    <span className="text-xs font-bold text-slate-400">{stepIndex + 1} of {STEPS.length}</span>
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={onFinish} className="h-10 rounded-xl px-3 text-xs font-extrabold text-slate-300 hover:bg-white/10 hover:text-white">Skip</button>
                        <Button type="button" onClick={goNext} className="h-10 rounded-xl px-4 text-xs font-extrabold">
                            {isLastStep ? 'Start exploring' : 'Next'} <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
                        </Button>
                    </div>
                </div>
            </section>
        </div>
    );
}
