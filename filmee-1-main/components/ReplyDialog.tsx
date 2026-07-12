import React from 'react';
import { Dialog } from '../types';
import { ConversationComposer, conversationTargetFromDialog } from './ConversationComposer';

interface ReplyDialogProps {
    isOpen: boolean;
    onClose: () => void;
    replyingTo: Dialog | null;
    initialText?: string;
    onReplyPosted: () => void;
}

/** Legacy wrapper retained for callers outside the main feed surfaces. */
export function ReplyDialog({ isOpen, onClose, replyingTo, initialText = '', onReplyPosted }: ReplyDialogProps) {
    const target = replyingTo ? { ...conversationTargetFromDialog(replyingTo), initialText } : null;
    return (
        <ConversationComposer
            isOpen={isOpen}
            onClose={onClose}
            target={target}
            onReplyPosted={onReplyPosted}
        />
    );
}
