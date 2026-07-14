import React, { useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Comment, ConversationTarget, Dialog } from '../types';
import { ConversationComposer, conversationTargetFromComment, conversationTargetFromDialog } from '../components/ConversationComposer';
import { navigateBackOrHome } from '../utils/navigation';

/** Backward-compatible route. New reply actions keep their originating screen mounted. */
export default function Reply() {
    const navigate = useNavigate();
    const location = useLocation();

    const target = useMemo<ConversationTarget | null>(() => {
        const state = location.state as {
            target?: ConversationTarget;
            replyingTo?: Dialog | Comment;
            initialText?: string;
            contentType?: 'dialog' | 'review';
        } | null;
        if (state?.target) return state.target;
        if (!state?.replyingTo) return null;
        const legacyTarget = 'dialogId' in state.replyingTo
            ? conversationTargetFromComment(state.replyingTo, state.contentType || 'dialog')
            : conversationTargetFromDialog(state.replyingTo);
        return { ...legacyTarget, initialText: state.initialText || legacyTarget.initialText };
    }, [location.state]);

    useEffect(() => {
        if (!target) navigate('/home', { replace: true });
    }, [navigate, target]);

    if (!target) return null;
    return (
        <div className="min-h-dvh bg-background">
            <ConversationComposer
                isOpen
                target={target}
                onClose={() => navigateBackOrHome(navigate)}
            />
        </div>
    );
}
