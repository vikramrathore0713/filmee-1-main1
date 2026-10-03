import React, { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { ComposeDialog } from '../components/ComposeDialog';
import { mockDb } from '../mockDb';
import type { Dialog, MovieTag } from '../types';
import { navigateBackOrHome } from '../utils/navigation';

interface DialogVideoData {
    videoUrl: string | null;
    videoStartTime?: number;
    videoEndTime?: number;
}

/**
 * Route-compatible entry point for PWA shortcuts, bookmarks, and older links.
 * The actual creation experience is shared with Home so every entry point has
 * the same review, media, tagging, draft-recovery, and error behavior.
 */
export default function Compose() {
    const navigate = useNavigate();
    const location = useLocation();
    const dialogToEdit = (location.state as { dialogToEdit?: Dialog } | null)?.dialogToEdit ?? null;
    const initialKind = (location.state as { composeType?: string } | null)?.composeType === 'review' ? 'review' : undefined;

    const closeComposer = useCallback(() => {
        navigateBackOrHome(navigate);
    }, [navigate]);

    const submitDialog = useCallback(async (
        text: string,
        id?: string,
        imageUrl?: string | null,
        videoData?: DialogVideoData,
        movieTags?: MovieTag[],
    ) => {
        if (id) {
            // `null` clears existing image media; `undefined` leaves it unchanged.
            await mockDb.updateDialog(id, text, imageUrl, videoData, movieTags);
            return;
        }

        await mockDb.createDialog(text, imageUrl || undefined, videoData, movieTags);
    }, []);

    return (
        <main className="min-h-dvh bg-background" aria-label="Create on Filmee">
            <ComposeDialog
                isOpen
                onClose={closeComposer}
                onSubmit={submitDialog}
                onReviewPosted={async () => undefined}
                dialogToEdit={dialogToEdit}
                manageModalHistory={false}
                initialKind={initialKind}
            />
        </main>
    );
}
