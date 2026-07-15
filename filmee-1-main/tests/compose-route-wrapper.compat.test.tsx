import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const dbMocks = vi.hoisted(() => ({
    createDialog: vi.fn(),
    updateDialog: vi.fn(),
}));

vi.mock('../mockDb', () => ({
    mockDb: {
        createDialog: dbMocks.createDialog,
        updateDialog: dbMocks.updateDialog,
    },
}));

vi.mock('../components/ComposeDialog', () => ({
    ComposeDialog: ({ isOpen, onSubmit, dialogToEdit, manageModalHistory }: any) => isOpen ? (
        <section aria-label="Shared ComposeDialog">
            <output aria-label="Edit target">{dialogToEdit?.id ?? 'new'}</output>
            <output aria-label="Modal history mode">{String(manageModalHistory)}</output>
            {dialogToEdit ? (
                <>
                    <button
                        type="button"
                        onClick={() => void onSubmit(
                            'Edited from the route',
                            dialogToEdit.id,
                            '/edited-poster.jpg',
                            { videoUrl: '/edited-clip.mp4', videoStartTime: 3, videoEndTime: 12 },
                            [{ id: '22', title: 'Arrival', tagName: 'arrival', media_type: 'movie' }],
                        )}
                    >
                        Submit route edit
                    </button>
                    <button
                        type="button"
                        onClick={() => void onSubmit('Edited without image', dialogToEdit.id, null)}
                    >
                        Remove route image
                    </button>
                </>
            ) : (
                <button
                    type="button"
                    onClick={() => void onSubmit(
                        'Created from the route',
                        undefined,
                        '/new-poster.jpg',
                        { videoUrl: '/new-clip.mp4', videoStartTime: 1, videoEndTime: 8 },
                        [{ id: '11', title: 'Dune', tagName: 'dune', media_type: 'movie' }],
                    )}
                >
                    Submit route create
                </button>
            )}
        </section>
    ) : null,
}));

import Compose from '../pages/Compose';

describe('/compose compatibility wrapper', () => {
    beforeEach(() => {
        dbMocks.createDialog.mockReset();
        dbMocks.createDialog.mockResolvedValue(undefined);
        dbMocks.updateDialog.mockReset();
        dbMocks.updateDialog.mockResolvedValue(undefined);
    });

    it('renders the shared ComposeDialog and preserves new-dialog persistence', async () => {
        const user = userEvent.setup();
        render(
            <MemoryRouter initialEntries={['/compose']}>
                <Routes>
                    <Route path="/compose" element={<Compose />} />
                </Routes>
            </MemoryRouter>,
        );

        expect(screen.getByRole('main', { name: 'Create on Filmee' })).toBeInTheDocument();
        expect(screen.getByRole('region', { name: 'Shared ComposeDialog' })).toBeInTheDocument();
        expect(screen.getByLabelText('Edit target')).toHaveTextContent('new');
        expect(screen.getByLabelText('Modal history mode')).toHaveTextContent('false');

        await user.click(screen.getByRole('button', { name: 'Submit route create' }));

        await waitFor(() => expect(dbMocks.createDialog).toHaveBeenCalledOnce());
        expect(dbMocks.createDialog).toHaveBeenCalledWith(
            'Created from the route',
            '/new-poster.jpg',
            { videoUrl: '/new-clip.mp4', videoStartTime: 1, videoEndTime: 8 },
            [{ id: '11', title: 'Dune', tagName: 'dune', media_type: 'movie' }],
        );
        expect(dbMocks.updateDialog).not.toHaveBeenCalled();
    });

    it('passes an edit target from route state and preserves update persistence', async () => {
        const user = userEvent.setup();
        const dialogToEdit = {
            id: 'dialog-42',
            text: 'Original thought',
            user: 'Avery Stone',
            username: 'avery',
            imageUrl: null,
            videoUrl: null,
            movieTags: [],
        };

        render(
            <MemoryRouter initialEntries={[{ pathname: '/compose', state: { dialogToEdit } }]}>
                <Routes>
                    <Route path="/compose" element={<Compose />} />
                </Routes>
            </MemoryRouter>,
        );

        expect(screen.getByLabelText('Edit target')).toHaveTextContent('dialog-42');
        await user.click(screen.getByRole('button', { name: 'Submit route edit' }));

        await waitFor(() => expect(dbMocks.updateDialog).toHaveBeenCalledOnce());
        expect(dbMocks.updateDialog).toHaveBeenCalledWith(
            'dialog-42',
            'Edited from the route',
            '/edited-poster.jpg',
            { videoUrl: '/edited-clip.mp4', videoStartTime: 3, videoEndTime: 12 },
            [{ id: '22', title: 'Arrival', tagName: 'arrival', media_type: 'movie' }],
        );
        expect(dbMocks.createDialog).not.toHaveBeenCalled();

        dbMocks.updateDialog.mockClear();
        await user.click(screen.getByRole('button', { name: 'Remove route image' }));
        await waitFor(() => expect(dbMocks.updateDialog).toHaveBeenCalledWith(
            'dialog-42',
            'Edited without image',
            null,
            undefined,
            undefined,
        ));
    });
});
