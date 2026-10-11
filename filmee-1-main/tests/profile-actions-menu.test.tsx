import React, { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ProfileActionsMenu } from '../components/ProfileActionsMenu';
import { RouteVisibility } from '../components/RouteVisibility';

function Fixture({ visible = true, onAction = vi.fn() }: { visible?: boolean; onAction?: () => void }) {
    const [open, setOpen] = useState(false);
    return <MemoryRouter><RouteVisibility.Provider value={visible}>
        <div style={{ overflow: 'hidden', transform: 'translateX(0)' }}>
            <ProfileActionsMenu open={open} onOpenChange={setOpen}>
                <button role="menuitem" tabIndex={-1} onClick={() => { setOpen(false); onAction(); }}>Change photo</button>
                <button role="menuitem" tabIndex={-1} disabled>Unavailable action</button>
                <button role="menuitem" tabIndex={-1} onClick={() => setOpen(false)}>Copy profile link</button>
            </ProfileActionsMenu>
            <button>Next control</button>
        </div>
    </RouteVisibility.Provider></MemoryRouter>;
}

describe('Profile action menu', () => {
    it('escapes clipping ancestors and exposes the menu to its trigger', async () => {
        const user = userEvent.setup();
        const { container } = render(<Fixture />);
        const trigger = screen.getByRole('button', { name: 'More profile actions' });
        await user.click(trigger);
        const menu = screen.getByRole('menu', { name: 'Profile actions' });
        expect(container.contains(menu)).toBe(false);
        expect(trigger).toHaveAttribute('aria-controls', menu.id);
        await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Change photo' })).toHaveFocus());
        await user.click(trigger);
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });

    it('supports arrow navigation, skips disabled actions, and restores focus on Escape', async () => {
        const user = userEvent.setup();
        render(<Fixture />);
        const trigger = screen.getByRole('button', { name: 'More profile actions' });
        trigger.focus();
        await user.keyboard('{ArrowUp}');
        await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Copy profile link' })).toHaveFocus());
        await user.keyboard('{ArrowDown}');
        expect(screen.getByRole('menuitem', { name: 'Change photo' })).toHaveFocus();
        await user.keyboard('{End}');
        expect(screen.getByRole('menuitem', { name: 'Copy profile link' })).toHaveFocus();
        await user.keyboard('{Escape}');
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
    });

    it('activates an action once and keeps focus at the trigger', async () => {
        const user = userEvent.setup();
        const onAction = vi.fn();
        render(<Fixture onAction={onAction} />);
        const trigger = screen.getByRole('button', { name: 'More profile actions' });
        await user.click(trigger);
        await user.click(screen.getByRole('menuitem', { name: 'Change photo' }));
        expect(onAction).toHaveBeenCalledOnce();
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
    });

    it('dismisses on touch outside and preserves the second-tap dismissal across Safari blur', async () => {
        const user = userEvent.setup();
        render(<Fixture />);
        const trigger = screen.getByRole('button', { name: 'More profile actions' });
        await user.click(trigger);
        await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Change photo' })).toHaveFocus());
        fireEvent.pointerDown(trigger, { pointerType: 'touch' });
        fireEvent.blur(screen.getByRole('menuitem', { name: 'Change photo' }), { relatedTarget: null });
        fireEvent.click(trigger, { detail: 1 });
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        await user.click(trigger);
        fireEvent.pointerDown(screen.getByRole('button', { name: 'Next control' }), { pointerType: 'touch' });
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });

    it('removes an inactive retained-screen portal immediately without focusing its hidden trigger', async () => {
        const user = userEvent.setup();
        const { rerender } = render(<Fixture />);
        const trigger = screen.getByRole('button', { name: 'More profile actions' });
        await user.click(trigger);
        await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Change photo' })).toHaveFocus());
        const focus = vi.spyOn(trigger, 'focus');
        rerender(<Fixture visible={false} />);
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(focus).not.toHaveBeenCalled();
        rerender(<Fixture visible />);
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });

    it('cleans pending focus work and portal on unmount', async () => {
        const user = userEvent.setup();
        const { unmount } = render(<Fixture />);
        await user.click(screen.getByRole('button', { name: 'More profile actions' }));
        unmount();
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
});
