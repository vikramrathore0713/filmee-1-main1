import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Dropdown } from '../components/Dropdown';

const actions = () => ({ onEdit: vi.fn(), onDelete: vi.fn(), onReport: vi.fn() });

describe('Post action dropdown', () => {
    it('closes on a second touch press even when the menu loses focus without a related target', async () => {
        const user = userEvent.setup();
        const callbacks = actions();
        const onCard = vi.fn();
        render(<div onClick={onCard}><Dropdown {...callbacks} /></div>);
        const trigger = screen.getByRole('button', { name: 'More options' });
        await user.click(trigger);
        const edit = screen.getByRole('menuitem', { name: 'Edit' });
        await waitFor(() => expect(edit).toHaveFocus());
        // Safari can blur the focused menu item on touch without focusing the
        // trigger. Its click arrives after the blur has already closed the menu.
        fireEvent.pointerDown(trigger, { pointerType: 'touch' });
        fireEvent.blur(edit, { relatedTarget: null });
        fireEvent.click(trigger, { detail: 1 });
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        expect(onCard).not.toHaveBeenCalled();
        expect(callbacks.onEdit).not.toHaveBeenCalled();
        expect(callbacks.onDelete).not.toHaveBeenCalled();
    });

    it('portals out of clipping cards and closes on a second press without activating the card', async () => {
        const user = userEvent.setup();
        const onCard = vi.fn();
        const { container } = render(<div onClick={onCard} style={{ overflow: 'hidden', height: 44 }}><Dropdown {...actions()} /></div>);
        const trigger = screen.getByRole('button', { name: 'More options' });
        await user.click(trigger);
        await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus());
        expect(container.contains(screen.getByRole('menu'))).toBe(false);
        await user.click(trigger);
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        expect(onCard).not.toHaveBeenCalled();
    });

    it('activates an action once, restores trigger focus, and removes the closed menu immediately', async () => {
        const user = userEvent.setup();
        const callbacks = actions();
        render(<Dropdown {...callbacks} />);
        const trigger = screen.getByRole('button', { name: 'More options' });
        await user.click(trigger);
        await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
        expect(callbacks.onDelete).toHaveBeenCalledOnce();
        expect(callbacks.onEdit).not.toHaveBeenCalled();
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
    });

    it('dismisses with touch pointer input outside the menu', async () => {
        const user = userEvent.setup();
        render(<><Dropdown {...actions()} /><button>Outside</button></>);
        await user.click(screen.getByRole('button', { name: 'More options' }));
        fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }), { pointerType: 'touch' });
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });

    it('keeps backward keyboard navigation at the trigger without reopening', async () => {
        const user = userEvent.setup();
        render(<Dropdown {...actions()} />);
        const trigger = screen.getByRole('button', { name: 'More options' });
        await user.click(trigger);
        await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus());
        await user.tab({ shift: true });
        expect(trigger).toHaveFocus();
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });

    it('clears a canceled touch press before the next keyboard activation', async () => {
        const user = userEvent.setup();
        render(<Dropdown {...actions()} />);
        const trigger = screen.getByRole('button', { name: 'More options' });
        await user.click(trigger);
        const edit = screen.getByRole('menuitem', { name: 'Edit' });
        await waitFor(() => expect(edit).toHaveFocus());
        fireEvent.pointerDown(trigger, { pointerType: 'touch' });
        fireEvent.pointerCancel(trigger, { pointerType: 'touch' });
        fireEvent.blur(edit, { relatedTarget: null });
        fireEvent.click(trigger, { detail: 0 });
        expect(screen.getByRole('menu')).toBeInTheDocument();
        expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });
});
