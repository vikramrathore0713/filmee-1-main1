import { useRef, type Dispatch, type SetStateAction } from 'react';
import { mockDb } from '../mockDb';
import type { Comment } from '../types';

/** Live snapshots must preserve pending edits/deletes, including unrelated new replies. */
export function useCommentMutations(scope: string, setComments: Dispatch<SetStateAction<Comment[]>>) {
    const current = useRef(scope);
    current.current = scope;
    const pending = useRef(new Map<string, { text?: string; deleted?: boolean; latest?: Comment }>());
    const key = (id: string) => `${scope}:${id}`;
    const mergeSnapshot = (comments: Comment[]) => {
        const byId = new Map(comments.map(comment => [comment.id, comment]));
        for (const [requestKey, intent] of pending.current) {
            if (intent.deleted && requestKey.startsWith(`${scope}:`)) {
                intent.latest = byId.get(requestKey.slice(scope.length + 1));
            }
        }
        return comments.flatMap(comment => {
            const intent = pending.current.get(key(comment.id));
            if (intent?.deleted) return [];
            return [{ ...comment, ...(intent?.text !== undefined ? { text: intent.text } : {}) }];
        });
    };
    const edit = async (comment: Comment, text: string) => {
        if (comment.text === text) return;
        const requestScope = scope;
        const requestKey = key(comment.id);
        pending.current.set(requestKey, { text });
        setComments(items => items.map(item => item.id === comment.id ? { ...item, text } : item));
        try {
            await mockDb.updateComment(comment.id, text);
        } catch (error) {
            if (current.current === requestScope) {
                setComments(items => items.map(item => item.id === comment.id ? { ...item, text: comment.text } : item));
            }
            throw error;
        } finally { pending.current.delete(requestKey); }
    };
    const remove = async (comment: Comment, postId: string, onCountChange: (delta: number) => void) => {
        const requestScope = scope;
        const requestKey = key(comment.id);
        pending.current.set(requestKey, { deleted: true, latest: comment });
        setComments(items => items.filter(item => item.id !== comment.id));
        onCountChange(-1);
        try {
            await mockDb.deleteComment(comment.id, postId);
        } catch (error) {
            const latest = pending.current.get(requestKey)?.latest;
            if (current.current === requestScope && latest) {
                setComments(items => items.some(item => item.id === comment.id) ? items : [...items, latest]);
                onCountChange(1);
            }
            throw error;
        } finally { pending.current.delete(requestKey); }
    };
    return { mergeSnapshot, edit, remove };
}
