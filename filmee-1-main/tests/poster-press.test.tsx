import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PosterPressFeedback } from '../components/PosterPressFeedback';

function pointer(node: Element, type: string, options: Record<string, unknown> = {}) {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 50, clientY: 50, ...options });
    Object.defineProperties(event, {
        pointerId: { value: options.pointerId ?? 1 },
        isPrimary: { value: options.isPrimary ?? true },
    });
    fireEvent(node, event);
    return event;
}
function fixture() {
    const navigate = vi.fn();
    render(<><PosterPressFeedback /><button data-poster-pressable onClick={navigate}>
        <span>Movie poster</span><span>Movie title</span>
    </button></>);
    const card = screen.getByRole('button');
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 100, bottom: 100 } as DOMRect);
    return { card, navigate };
}
afterEach(() => vi.restoreAllMocks());

describe('shared poster touch feedback', () => {
    it('acknowledges touch-down anywhere in the card before a native click navigates once', () => {
        const { card, navigate } = fixture();
        pointer(screen.getByText('Movie title'), 'pointerdown');
        expect(card).toHaveAttribute('data-poster-pressed', 'true');
        expect(navigate).not.toHaveBeenCalled();
        pointer(card, 'pointerup');
        fireEvent.click(card, { detail: 1 });
        expect(navigate).toHaveBeenCalledOnce();
    });

    it.each(['pointercancel', 'scroll', 'drag'])('clears feedback and rejects accidental activation after %s', gesture => {
        const { card, navigate } = fixture();
        pointer(card, 'pointerdown');
        if (gesture === 'scroll') fireEvent.scroll(document);
        else if (gesture === 'drag') pointer(card, 'pointermove', { clientX: 70 });
        else pointer(card, 'pointercancel');
        expect(card).not.toHaveAttribute('data-poster-pressed');
        pointer(card, 'pointerup');
        fireEvent.click(card, { detail: 1 });
        expect(navigate).not.toHaveBeenCalled();
        pointer(card, 'pointerdown');
        pointer(card, 'pointerup');
        fireEvent.click(card, { detail: 1 });
        expect(navigate).toHaveBeenCalledOnce();
    });

    it('does not suppress a touch click when pointer-out arrives after touch-end', () => {
        const { card, navigate } = fixture();
        pointer(card, 'pointerdown');
        pointer(card, 'pointerup');
        pointer(card, 'pointerout', { clientX: 150 });
        fireEvent.click(card, { detail: 1 });
        expect(navigate).toHaveBeenCalledOnce();
    });

    it('does not flicker when the scaled edge moves away from a stationary pointer', () => {
        const { card, navigate } = fixture();
        pointer(card, 'pointerdown', { clientX: 1 });
        pointer(card, 'pointerout', { clientX: 1 });
        expect(card).toHaveAttribute('data-poster-pressed', 'true');
        pointer(card, 'pointerup');
        fireEvent.click(card, { detail: 1 });
        expect(navigate).toHaveBeenCalledOnce();
    });

    it('keeps rapid taps responsive and never synthesizes extra clicks', () => {
        const { card, navigate } = fixture();
        for (let i = 0; i < 20; i++) {
            pointer(card, 'pointerdown');
            expect(card).toHaveAttribute('data-poster-pressed', 'true');
            pointer(card, 'pointerup');
            fireEvent.click(card, { detail: 1 });
        }
        expect(navigate).toHaveBeenCalledTimes(20);
    });

    it('preserves keyboard activation even after a cancelled pointer gesture', () => {
        const { card, navigate } = fixture();
        pointer(card, 'pointerdown');
        pointer(card, 'pointercancel');
        fireEvent.keyDown(card, { key: 'Enter' });
        expect(card).toHaveAttribute('data-poster-pressed', 'true');
        fireEvent.click(card, { detail: 0 });
        fireEvent.keyUp(card, { key: 'Enter' });
        expect(navigate).toHaveBeenCalledOnce();
    });

    it('leaves disabled surfaces, nested controls and right clicks alone', () => {
        render(<><PosterPressFeedback /><button data-poster-pressable disabled>Disabled</button>
            <div data-poster-pressable><button>Nested control</button></div></>);
        const disabled = screen.getByText('Disabled');
        pointer(disabled, 'pointerdown');
        expect(disabled).not.toHaveAttribute('data-poster-pressed');
        const nested = screen.getByText('Nested control');
        pointer(nested, 'pointerdown');
        expect(nested.parentElement).not.toHaveAttribute('data-poster-pressed');
        pointer(nested.parentElement!, 'pointerdown', { button: 2 });
        expect(nested.parentElement).not.toHaveAttribute('data-poster-pressed');
    });

    it('cleans up pressed state and document handlers when the shell unmounts', () => {
        const { unmount } = render(<><PosterPressFeedback /><button data-poster-pressable>Poster</button></>);
        const card = screen.getByRole('button');
        pointer(card, 'pointerdown');
        unmount();
        expect(card).not.toHaveAttribute('data-poster-pressed');
    });
});
