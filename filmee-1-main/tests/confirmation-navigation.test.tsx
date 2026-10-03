import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { Modal, ModalContent } from '../components/ui';

function Confirmation({ confirm }: { confirm: () => void }) {
    const [open, setOpen] = useState(true);
    return <ConfirmationModal isOpen={open} onClose={() => setOpen(false)} onConfirm={confirm}
        title="Discard draft?" message="Remove this draft." confirmText="Discard" cancelText="Keep writing" />;
}
function finishHistoryPop() {
    act(() => {
        window.history.replaceState({ idx: 1, key: 'review-page' }, '', '/review');
        window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
    });
}
describe('confirmation navigation ordering', () => {
    beforeEach(() => {
        window.history.replaceState({ idx: 1, key: 'review-page' }, '', '/review');
        vi.spyOn(window.history, 'back').mockImplementation(() => {});
    });
    it('waits for confirmation history removal before acting, even after repeated taps', async () => {
        const confirm = vi.fn();
        render(<Confirmation confirm={confirm} />);
        const button = screen.getByRole('button', { name: 'Discard', exact: true });
        fireEvent.click(button);
        fireEvent.click(button);
        expect(window.history.back).toHaveBeenCalledOnce();
        expect(confirm).not.toHaveBeenCalled();
        finishHistoryPop();
        await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    });
    it('keeps the draft when the confirmation is canceled', async () => {
        const confirm = vi.fn();
        render(<Confirmation confirm={confirm} />);
        fireEvent.click(screen.getByRole('button', { name: 'Keep writing' }));
        finishHistoryPop();
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(confirm).not.toHaveBeenCalled();
    });
    it('completes a close without a sentinel for a page-owned modal', () => {
        const afterClose = vi.fn();
        function PageDialog() {
            const [open, setOpen] = useState(true);
            return <Modal isOpen={open} onClose={() => setOpen(false)} manageHistory={false} onAfterClose={afterClose}>
                <ModalContent><button onClick={() => setOpen(false)}>Close page dialog</button></ModalContent>
            </Modal>;
        }
        render(<PageDialog />);
        fireEvent.click(screen.getByRole('button', { name: 'Close page dialog' }));
        expect(afterClose).toHaveBeenCalledOnce();
        expect(window.history.back).not.toHaveBeenCalled();
    });
});
