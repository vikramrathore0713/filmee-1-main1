import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MovieInterestButton } from '../components/movie-details/MovieInterestButton';
import { RouteVisibility } from '../components/RouteVisibility';

const settings = { reduced: false };

class TestAnimation {
    currentTime = 0;
    play = vi.fn();
    pause = vi.fn();
    cancel = vi.fn();
    finish!: () => void;
    finished = new Promise<void>(resolve => { this.finish = resolve; });
    constructor(public frames: Keyframe[] | PropertyIndexedKeyframes, public options: KeyframeAnimationOptions) {}
}

describe('interested button motion', () => {
    const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
    let animations: TestAnimation[];
    let intersection: IntersectionObserverCallback;
    let resize: ResizeObserverCallback;
    let disconnect: ReturnType<typeof vi.fn>;
    let motionChanged: () => void;
    let removeMotionListener: ReturnType<typeof vi.fn>;
    beforeEach(() => {
        settings.reduced = false;
        animations = [];
        disconnect = vi.fn();
        removeMotionListener = vi.fn();
        vi.stubGlobal('matchMedia', () => ({
            get matches() { return settings.reduced; },
            addEventListener: (_event: string, listener: () => void) => { motionChanged = listener; },
            removeEventListener: removeMotionListener,
        }));
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(343);
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(46);
        const getStyle = window.getComputedStyle.bind(window);
        vi.spyOn(window, 'getComputedStyle').mockImplementation(element => {
            const style = getStyle(element);
            if (element.classList.contains('movie-interest-button')) style.borderTopLeftRadius = '999px';
            return style;
        });
        Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: vi.fn((frames, options) => {
            const animation = new TestAnimation(frames!, options as KeyframeAnimationOptions);
            animations.push(animation);
            return animation as unknown as Animation;
        }) });
        vi.stubGlobal('IntersectionObserver', class {
            constructor(callback: IntersectionObserverCallback) { intersection = callback; }
            observe() {}
            disconnect = disconnect;
        });
        vi.stubGlobal('ResizeObserver', class {
            constructor(callback: ResizeObserverCallback) { resize = callback; }
            observe() {}
            disconnect = disconnect;
        });
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        if (originalAnimate) Object.defineProperty(Element.prototype, 'animate', originalAnimate);
        else delete (Element.prototype as Partial<Element>).animate;
    });

    const button = (interested: boolean, revision = 0) => (
        <MovieInterestButton count={45} interested={interested} actionRevision={revision} onClick={vi.fn()} />
    );

    it('fits the rounded perimeter to layout dimensions and plays the quiet idle orbit', () => {
        const { container } = render(button(false));
        expect(container.querySelector('svg.movie-interest-orbit')).toHaveAttribute('viewBox', '0 0 343 46');
        expect(container.querySelector('rect')).toHaveAttribute('width', '340');
        expect(container.querySelector('rect')).toHaveAttribute('rx', '21.5');
        expect(screen.getByRole('button')).toHaveAttribute('data-orbit-running', 'true');
        expect(animations).toHaveLength(1);
        expect(animations[0].options).toMatchObject({ duration: 5000, iterations: Infinity });
        act(() => resize([], {} as ResizeObserver));
        expect(animations).toHaveLength(1);
    });

    it('continues the same orbit phase on a valid add and settles without another save callback', async () => {
        const onClick = vi.fn();
        const { rerender } = render(<MovieInterestButton count={45} interested={false} onClick={onClick} />);
        animations[0].currentTime = 1750;
        fireEvent.click(screen.getByRole('button'));
        expect(onClick).toHaveBeenCalledTimes(1);
        expect(animations).toHaveLength(1); // A rejected/guest click cannot launch presentation effects.
        rerender(<MovieInterestButton count={46} interested actionRevision={1} onClick={onClick} />);
        expect(screen.getByRole('button')).toHaveAttribute('data-interest-activating', 'true');
        expect((animations[1].frames as Keyframe[])[0].strokeDashoffset).toBe('-35');
        expect((animations[1].frames as Keyframe[]).at(-1)?.strokeDashoffset).toBe('-135');
        expect(animations[2].options).toMatchObject({ delay: 260, duration: 500 });
        await act(async () => animations[2].finish());
        expect(screen.getByRole('button')).not.toHaveAttribute('data-interest-activating');
        expect(screen.getByRole('button')).toHaveAttribute('data-orbit-running', 'false');
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('restores selected data quietly and reverses on removal without replaying activation', () => {
        const { rerender } = render(button(false));
        rerender(button(true));
        expect(animations).toHaveLength(1);
        expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
        rerender(button(false, 1));
        expect(screen.getByRole('button')).toHaveAttribute('data-orbit-running', 'true');
        expect(animations).toHaveLength(1);
        rerender(button(true, 1)); // A failed removal restores the confirmed selection.
        expect(animations).toHaveLength(1);
        expect(screen.getByRole('button')).not.toHaveAttribute('data-interest-activating');
        rerender(button(true, 0)); // Loading another viewer/title resets the existing session revision.
        expect(animations).toHaveLength(1);
        expect(screen.getByRole('button')).not.toHaveAttribute('data-interest-activating');
    });

    it('shares the card label and optimistic activation while locking a pending save', () => {
        const onClick = vi.fn();
        const card = (interested: boolean, pending: boolean, revision: number) => <MovieInterestButton
            className="filmee-interest-button" count={17} interested={interested} pending={pending}
            actionRevision={revision} idleLabel="Mark as Interested" showCount={false}
            ariaLabel={`${interested ? 'Remove interest in' : 'Mark as interested in'} Future Film`} onClick={onClick} />;
        const { rerender, container } = render(card(false, false, 0));
        expect(screen.getByRole('button', { name: 'Mark as interested in Future Film' })).toHaveClass('filmee-interest-button');
        expect(container.querySelector('.movie-interest-label-idle')).toHaveTextContent('Mark as Interested');
        expect(container.querySelector('.movie-interest-count')).toBeNull();
        rerender(card(true, true, 1));
        const button = screen.getByRole('button', { name: 'Remove interest in Future Film' });
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute('aria-busy', 'true');
        expect(button).toHaveAttribute('data-interest-activating', 'true');
        fireEvent.click(button);
        expect(onClick).not.toHaveBeenCalled();
        rerender(card(false, false, 1)); // A failed save restores the idle effect.
        expect(button).not.toHaveAttribute('data-interest-activating');
        expect(button).toHaveAttribute('data-orbit-running', 'true');
    });

    it('cancels activation on rollback and ignores old completion after another add', async () => {
        const { rerender } = render(button(false));
        rerender(button(true, 1));
        const oldPulse = animations[2];
        rerender(button(false, 1));
        expect(animations[1].cancel).toHaveBeenCalled();
        expect(oldPulse.cancel).toHaveBeenCalled();
        expect(screen.getByRole('button')).toHaveAttribute('data-orbit-running', 'true');
        rerender(button(true, 2));
        await act(async () => oldPulse.finish());
        expect(screen.getByRole('button')).toHaveAttribute('data-interest-activating', 'true');
    });

    it('pauses outside the viewport and hidden retained routes, then cleans up every observer and animation', () => {
        const { rerender, unmount } = render(<RouteVisibility.Provider value>{button(false)}</RouteVisibility.Provider>);
        act(() => intersection([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
        expect(screen.getByRole('button')).toHaveAttribute('data-orbit-running', 'false');
        act(() => intersection([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
        expect(screen.getByRole('button')).toHaveAttribute('data-orbit-running', 'true');
        rerender(<RouteVisibility.Provider value={false}>{button(false)}</RouteVisibility.Provider>);
        expect(screen.getByRole('button')).toHaveAttribute('data-orbit-running', 'false');
        unmount();
        expect(disconnect).toHaveBeenCalled();
        expect(animations.every(animation => animation.cancel.mock.calls.length > 0)).toBe(true);
    });

    it('uses static feedback under reduced motion and suppresses activation while disabled', () => {
        settings.reduced = true;
        const { rerender } = render(button(false));
        rerender(button(true, 1));
        expect(screen.getByRole('button')).toHaveAttribute('data-orbit-running', 'false');
        expect(animations).toHaveLength(1);
        settings.reduced = false;
        rerender(<MovieInterestButton count={45} interested={false} disabled actionRevision={2} onClick={vi.fn()} />);
        expect(screen.getByRole('button')).toBeDisabled();
        expect(screen.getByRole('button')).toHaveAttribute('data-orbit-running', 'false');
    });

    it('responds to motion preference changes during a session and removes its listener', () => {
        const { rerender, unmount } = render(button(false));
        rerender(button(true, 1));
        act(() => { settings.reduced = true; motionChanged(); });
        expect(screen.getByRole('button')).not.toHaveAttribute('data-interest-activating');
        expect(animations[2].cancel).toHaveBeenCalled();
        rerender(button(false, 2));
        expect(screen.getByRole('button')).toHaveAttribute('data-orbit-running', 'false');
        act(() => { settings.reduced = false; motionChanged(); });
        expect(screen.getByRole('button')).toHaveAttribute('data-orbit-running', 'true');
        unmount();
        expect(removeMotionListener).toHaveBeenCalledWith('change', motionChanged);
    });
});
