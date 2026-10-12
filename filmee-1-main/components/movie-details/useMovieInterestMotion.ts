import { useLayoutEffect, useRef, useState } from 'react';
import { useRouteVisible } from '../RouteVisibility';

/** Presentation only. The page's existing revision/state owns saves and ticket launches. */
export function useMovieInterestMotion(interested: boolean, actionRevision: number, disabled: boolean) {
    const buttonRef = useRef<HTMLButtonElement>(null);
    const svgRef = useRef<SVGSVGElement>(null);
    const orbitRef = useRef<SVGGElement>(null);
    const pulseRef = useRef<HTMLSpanElement>(null);
    const idleRef = useRef<Animation | null>(null);
    const activationRef = useRef<Animation[]>([]);
    const inViewRef = useRef(true);
    const seenRevision = useRef(actionRevision);
    const [reduced, setReduced] = useState(() => typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const routeVisible = useRouteVisible();
    const current = useRef({ interested, disabled, reduced, routeVisible });
    current.current = { interested, disabled, reduced, routeVisible };

    const cancelActivation = () => {
        const animations = activationRef.current;
        activationRef.current = [];
        animations.forEach(animation => animation.cancel());
        buttonRef.current?.removeAttribute('data-interest-activating');
    };
    const syncIdle = () => {
        const state = current.current;
        const running = !state.interested && !state.disabled && !state.reduced && state.routeVisible
            && inViewRef.current && !document.hidden && activationRef.current.length === 0;
        if (running) idleRef.current?.play();
        else idleRef.current?.pause();
        buttonRef.current?.setAttribute('data-orbit-running', running && Boolean(idleRef.current) ? 'true' : 'false');
    };

    useLayoutEffect(() => {
        const button = buttonRef.current, svg = svgRef.current, orbit = orbitRef.current;
        if (!button || !svg || !orbit) return;
        let lastSize = '';
        const measure = () => {
            // Layout dimensions ignore the tactile press scale, so corners never wobble.
            const width = button.offsetWidth, height = button.offsetHeight;
            if (!width || !height || `${width}:${height}` === lastSize) return;
            lastSize = `${width}:${height}`;
            svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
            svg.querySelectorAll('rect').forEach(rect => {
                rect.setAttribute('width', String(width - 3));
                rect.setAttribute('height', String(height - 3));
                const radius = parseFloat(getComputedStyle(button).borderTopLeftRadius) || 14;
                rect.setAttribute('rx', String(Math.max(0, Math.min((height - 3) / 2, radius - 1.5))));
            });
        };
        measure();
        const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
        resize?.observe(button);
        if (!resize) window.addEventListener('resize', measure);

        if (typeof orbit.animate === 'function') {
            idleRef.current = orbit.animate({ strokeDashoffset: ['0', '-100'] }, {
                duration: 5000, iterations: Infinity, easing: 'linear',
            });
            idleRef.current.pause();
        }
        const visibility = () => {
            if (document.hidden) cancelActivation();
            syncIdle();
        };
        const intersection = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
            inViewRef.current = entry.isIntersecting;
            if (!entry.isIntersecting) cancelActivation();
            syncIdle();
        });
        intersection?.observe(button);
        const motionPreference = typeof window.matchMedia === 'function'
            ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
        const motionChanged = () => setReduced(Boolean(motionPreference?.matches));
        motionPreference?.addEventListener('change', motionChanged);
        document.addEventListener('visibilitychange', visibility);
        syncIdle();
        return () => {
            resize?.disconnect();
            intersection?.disconnect();
            window.removeEventListener('resize', measure);
            motionPreference?.removeEventListener('change', motionChanged);
            document.removeEventListener('visibilitychange', visibility);
            cancelActivation();
            idleRef.current?.cancel();
            idleRef.current = null;
        };
    }, []);

    useLayoutEffect(() => {
        const acceptedAction = actionRevision > seenRevision.current;
        seenRevision.current = actionRevision;
        cancelActivation();
        const orbit = orbitRef.current, pulse = pulseRef.current, idle = idleRef.current;
        if (acceptedAction && interested && !disabled && !reduced && routeVisible
            && inViewRef.current && !document.hidden && orbit && pulse && idle) {
            idle.pause();
            // Continue the same light from its current phase. Initial speed matches
            // the five-second orbit before easing into one 420ms revolution.
            const phase = -100 * ((Number(idle.currentTime ?? 0) % 5000) / 5000);
            const fast = orbit.animate([
                { strokeDashoffset: String(phase), opacity: 0.65 },
                { strokeDashoffset: String(phase - 85), opacity: 1, offset: 0.85 },
                { strokeDashoffset: String(phase - 100), opacity: 0 },
            ], { duration: 420, easing: 'cubic-bezier(0.4, 0.035, 0.7, 0.55)', fill: 'forwards' });
            const spread = pulse.animate([
                { transform: 'scale(0.15)', opacity: 0 },
                { transform: 'scale(0.7)', opacity: 0.65, offset: 0.3 },
                { transform: 'scale(1.8)', opacity: 0 },
            ], { delay: 260, duration: 500, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
            const animations = [fast, spread];
            activationRef.current = animations;
            buttonRef.current?.setAttribute('data-interest-activating', 'true');
            void spread.finished.then(() => {
                if (activationRef.current !== animations) return;
                cancelActivation();
                syncIdle();
            }).catch(() => {}); // Removal, rollback, hiding or unmount cancels cleanly.
        }
        syncIdle();
    }, [interested, actionRevision, disabled, reduced, routeVisible]);

    return { buttonRef, svgRef, orbitRef, pulseRef };
}
