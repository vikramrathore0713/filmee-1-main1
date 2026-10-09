import { useEffect, useRef, useState } from 'react';
import { mockDb } from '../mockDb';
import type { Comment, Dialog, Review } from '../types';
import { subscribeWithSessionRecovery } from '../utils/sessionSubscription';

/** Both detail presentations share the same live thread and resume behavior. */
export function useLiveConversation(
    id: string,
    type: 'review' | 'dialog',
    viewerId: string | undefined,
    onComments: (comments: Comment[]) => void,
    onPost: (post: Review | Dialog) => void,
    onError: () => void,
) {
    const handlers = useRef({ onComments, onPost, onError });
    const [attempt, setAttempt] = useState(0);
    handlers.current = { onComments, onPost, onError };
    useEffect(() => {
        if (!id) return;
        let stopComments: (() => void) | undefined;
        let stopPost: (() => void) | undefined;
        let second = 0;
        // Preserve the existing first paint before attaching remote reads.
        const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => {
            stopComments = subscribeWithSessionRecovery<Comment[]>(
                (next, fail) => mockDb.subscribeToComments(id, next, fail),
                comments => handlers.current.onComments(comments),
                () => handlers.current.onError(),
            );
            stopPost = subscribeWithSessionRecovery<Review | Dialog | null>(
                (next, fail) => mockDb.subscribeToConversationPost(type, id, next, fail),
                post => { if (post) handlers.current.onPost(post); },
                error => console.error('Conversation activity subscription failed', error),
            );
        }); });
        return () => {
            cancelAnimationFrame(first); cancelAnimationFrame(second);
            stopComments?.(); stopPost?.();
        };
    }, [id, type, viewerId, attempt]);
    return () => setAttempt(value => value + 1);
}
