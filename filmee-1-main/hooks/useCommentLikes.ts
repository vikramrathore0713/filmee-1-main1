import { haptic } from '../utils/haptics';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { mockDb } from '../mockDb';
import type { Comment } from '../types';

export function useCommentLikes(
    scope: string,
    userId: string | undefined,
    setComments: Dispatch<SetStateAction<Comment[]>>,
) {
    const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
    const [error, setError] = useState('');
    const activeScope = `${scope}:${userId || ''}`;
    const scopeRef = useRef(activeScope);
    scopeRef.current = activeScope;
    const pending = useRef(new Set<string>());
    const intents = useRef(new Map<string, { liked: boolean; acknowledged: boolean }>());
    useEffect(() => {
        setPendingIds(new Set());
        setError('');
    }, [activeScope]);

    const toggle = async (comment: Comment) => {
        if (!userId) return;
        const requestScope = activeScope;
        const key = `${requestScope}:${comment.id}`;
        if (pending.current.has(key)) return;
        pending.current.add(key);
        setPendingIds(ids => new Set(ids).add(comment.id));
        setError('');
        haptic('lightImpact');
        const previouslyLiked = Boolean(comment.likedBy?.includes(userId));
        const desiredLiked = !previouslyLiked;
        const intent = { liked: desiredLiked, acknowledged: false };
        intents.current.set(key, intent);
        const applyMembership = (item: Comment, liked: boolean): Comment => {
            const others = (item.likedBy || []).filter(id => id !== userId);
            const likedBy = liked ? [...others, userId] : others;
            return { ...item, likedBy, likes: likedBy.length };
        };
        setComments(items => items.map(item => item.id === comment.id ? applyMembership(item, desiredLiked) : item));
        try {
            const result = await mockDb.toggleCommentLike(comment.id, desiredLiked);
            if (scopeRef.current === requestScope && result && !intent.acknowledged) {
                setComments(items => items.map(item => item.id === comment.id ? { ...item, ...result } : item));
            }
        } catch (failure) {
            haptic('error');
            console.error('Failed to like comment', failure);
            if (scopeRef.current === requestScope) {
                setComments(items => items.map(item => item.id === comment.id ? applyMembership(item, previouslyLiked) : item));
                setError('Could not update this like. Please try again.');
            }
        } finally {
            pending.current.delete(key);
            intents.current.delete(key);
            if (scopeRef.current === requestScope) setPendingIds(ids => {
                const next = new Set(ids);
                next.delete(comment.id);
                return next;
            });
        }
    };
    const mergeSnapshot = (items: Comment[]) => items.map(item => {
        const intent = intents.current.get(`${activeScope}:${item.id}`);
        if (!intent || !userId) return item;
        if (Boolean(item.likedBy?.includes(userId)) === intent.liked) intent.acknowledged = true;
        const others = (item.likedBy || []).filter(id => id !== userId);
        const likedBy = intent.liked ? [...others, userId] : others;
        return { ...item, likedBy, likes: likedBy.length };
    });
    return { toggle, pendingIds, error, mergeSnapshot };
}
