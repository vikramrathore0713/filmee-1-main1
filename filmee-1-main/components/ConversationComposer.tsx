import { haptic } from '../utils/haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2, Pencil, Trash2, X } from 'lucide-react';
import { Comment, ConversationReplyPosted, ConversationTarget } from '../types';
import { DEFAULT_AVATAR, mockDb } from '../mockDb';
import { Button, Modal, ModalContent } from './ui';
import { getCanonicalReviewId } from '../utils/reviewLinks';
import { draftStore } from '../utils/draftStore';
import { useTextareaCaretVisibility } from '../hooks/useTextareaCaretVisibility';

interface ConversationComposerProps {
    isOpen: boolean;
    target: ConversationTarget | null;
    onClose: () => void;
    onReplyPosted?: ConversationReplyPosted;
    onOptimisticCountChange?: (delta: number, target: ConversationTarget) => void;
}

/** Shared reply surface: a keyboard-safe sheet on phones and a modal on larger screens. */
export function ConversationComposer({
    isOpen,
    target,
    onClose,
    onReplyPosted,
    onOptimisticCountChange,
}: ConversationComposerProps) {
    const [text, setText] = useState('');
    const [isPosting, setIsPosting] = useState(false);
    const [error, setError] = useState('');
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const { schedule: scheduleCaretVisibility, reveal: revealWritingField } = useTextareaCaretVisibility(textareaRef, text, isOpen && Boolean(target));
    const draftsRef = useRef(new Map<string, string>());
    const errorsRef = useRef(new Map<string, string>());
    const pendingTargetsRef = useRef(new Set<string>());
    const openSessionRef = useRef(0);
    const activeTargetKeyRef = useRef<string | null>(null);

    const targetKey = useMemo(() => target
        ? `${target.contentType}:${target.contentId}:${target.parentCommentId || 'root'}`
        : null, [target?.contentId, target?.contentType, target?.parentCommentId]);
    const persistentDraftKey = targetKey ? `reply:${targetKey}` : null;

    // These refs intentionally update during render so a dismissal immediately
    // invalidates an older async completion before its next microtask can run.
    activeTargetKeyRef.current = isOpen ? targetKey : null;

    useEffect(() => {
        if (!isOpen || !targetKey) return;
        openSessionRef.current += 1;
        setIsPosting(pendingTargetsRef.current.has(targetKey));
        const persistedDraft = persistentDraftKey ? draftStore.read<{ text: string }>(persistentDraftKey) : null;
        const recoveredText = draftsRef.current.get(targetKey) ?? persistedDraft?.text ?? target?.initialText ?? '';
        draftsRef.current.set(targetKey, recoveredText);
        setText(recoveredText);
        setError(errorsRef.current.get(targetKey) ?? '');
        const frame = requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
        return () => cancelAnimationFrame(frame);
    }, [isOpen, persistentDraftKey, targetKey, target?.initialText]);

    useEffect(() => {
        if (!isOpen) return;
        const frame = requestAnimationFrame(() => {
            const textarea = textareaRef.current;
            if (!textarea) return;
            textarea.style.height = '0px';
            textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 112), 280)}px`;
            scheduleCaretVisibility();
        });
        return () => cancelAnimationFrame(frame);
    }, [isOpen, scheduleCaretVisibility, text]);

    const closeAndRestoreFocus = () => {
        // Closing a surface must never depend on network latency. The request is
        // allowed to finish in the background and still reconciles its count.
        activeTargetKeyRef.current = null;
        openSessionRef.current += 1;
        onClose();
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const trimmedText = text.trim();
        if (!trimmedText || !target || !targetKey || pendingTargetsRef.current.has(targetKey)) return;

        const submittedTarget = target;
        const submittedTargetKey = targetKey;
        const submittedSession = openSessionRef.current;
        pendingTargetsRef.current.add(submittedTargetKey);
        draftsRef.current.set(submittedTargetKey, text);
        setIsPosting(true);
        setError('');
        errorsRef.current.delete(submittedTargetKey);
        onOptimisticCountChange?.(1, submittedTarget);
        try {
            const comment = await mockDb.addComment(submittedTarget.contentId, trimmedText, submittedTarget.parentCommentId);
            draftsRef.current.delete(submittedTargetKey);
            draftStore.remove(`reply:${submittedTargetKey}`);
            errorsRef.current.delete(submittedTargetKey);
            haptic('success');
            onReplyPosted?.(comment, submittedTarget);

            if (activeTargetKeyRef.current === submittedTargetKey) {
                setText('');
                setError('');
                if (openSessionRef.current === submittedSession) closeAndRestoreFocus();
            }
        } catch (submitError) {
            haptic('error');
            const message = 'Your reply could not be posted. Check your connection and try again.';
            onOptimisticCountChange?.(-1, submittedTarget);
            console.error('Failed to post reply', submitError);
            errorsRef.current.set(submittedTargetKey, message);
            if (activeTargetKeyRef.current === submittedTargetKey) {
                setError(message);
                requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
            }
        } finally {
            pendingTargetsRef.current.delete(submittedTargetKey);
            if (activeTargetKeyRef.current === submittedTargetKey) setIsPosting(false);
        }
    };

    if (!target) return null;

    return (
        <Modal
            isOpen={isOpen}
            onClose={closeAndRestoreFocus}
            ariaLabel={`Reply to ${target.author.displayName}`}
            className="conversation-composer-panel conversation-reply-panel h-full w-full"
            backdropClassName="conversation-composer-backdrop conversation-reply-backdrop"
            fullScreen
        >
            <ModalContent className="conversation-composer-surface flex h-full max-h-full min-h-0 w-full max-w-none flex-col rounded-none border-0 bg-card sm:h-auto sm:max-w-xl sm:rounded-[18px] sm:border">
                <header className="conversation-composer-header relative flex shrink-0 items-center gap-2 border-b border-border/80 bg-card/95 backdrop-blur-xl">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={closeAndRestoreFocus}
                        aria-label="Close reply composer"
                        className="z-10 h-11 w-11 shrink-0 rounded-[10px] text-foreground"
                    >
                        <X className="h-5 w-5" aria-hidden="true" />
                    </Button>
                    <h2 className="min-w-0 flex-1 truncate text-lg font-extrabold tracking-[-0.02em] text-foreground">Reply</h2>
                    <Button
                        type="submit"
                        form="conversation-reply-form"
                        disabled={!text.trim() || isPosting}
                        aria-label={isPosting ? 'Posting reply' : 'Reply'}
                        className="h-10 min-w-[4.75rem] shrink-0 rounded-[10px] px-4 font-extrabold"
                    >
                        {isPosting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : 'Reply'}
                    </Button>
                </header>

                <div className="conversation-composer-body min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 sm:py-5">
                    <div className="relative flex gap-3">
                        <div className="flex shrink-0 flex-col items-center">
                            <img
                                src={target.author.avatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(target.author.username || target.author.displayName)}`}
                                alt=""
                                className="h-10 w-10 rounded-full border border-border bg-muted object-cover"
                            />
                            <div className="my-2 w-px flex-1 bg-border" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1 pb-4">
                            <div className="mb-1 flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm">
                                <span className="truncate font-extrabold text-foreground">{target.author.displayName}</span>
                                <span className="truncate text-muted-foreground">@{target.author.username}</span>
                            </div>
                            <p className="line-clamp-3 whitespace-pre-wrap text-[15px] leading-6 text-foreground/90 sm:line-clamp-4">{target.excerpt}</p>
                        </div>
                    </div>

                    <form id="conversation-reply-form" onSubmit={handleSubmit} aria-busy={isPosting} className="flex min-h-0 gap-3">
                        <img
                            src={mockDb.currentUser?.profileImageUrl || DEFAULT_AVATAR}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded-full border border-border bg-muted object-cover"
                        />
                        <div className="min-w-0 flex-1">
                            <p className="mb-2 text-sm text-muted-foreground">
                                Replying to <span className="font-bold text-primary">@{target.author.username}</span>
                            </p>
                            <textarea
                                ref={textareaRef}
                                value={text}
                                onChange={(event) => {
                                    setText(event.target.value);
                                    if (targetKey) {
                                        draftsRef.current.set(targetKey, event.target.value);
                                        if (event.target.value.trim()) {
                                            draftStore.write(`reply:${targetKey}`, { text: event.target.value.slice(0, 1000) });
                                        } else {
                                            draftStore.remove(`reply:${targetKey}`);
                                        }
                                    }
                                    if (error) setError('');
                                    if (targetKey) errorsRef.current.delete(targetKey);
                                }}
                                placeholder="Post your reply"
                                aria-label="Reply text"
                                aria-describedby={error ? 'conversation-reply-error' : undefined}
                                aria-invalid={Boolean(error)}
                                onFocus={revealWritingField}
                                onSelect={scheduleCaretVisibility}
                                onClick={scheduleCaretVisibility}
                                onKeyUp={scheduleCaretVisibility}
                                readOnly={isPosting}
                                maxLength={1000}
                                onKeyDown={(event) => {
                                    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                                        event.preventDefault();
                                        event.currentTarget.form?.requestSubmit();
                                    }
                                }}
                                className="block min-h-28 w-full resize-none overflow-y-auto border-0 bg-transparent p-0 text-xl leading-7 text-foreground outline-none placeholder:text-muted-foreground/70 focus:ring-0 read-only:cursor-wait"
                            />
                            <div className="mt-3 flex min-h-6 items-start justify-between gap-3 border-t border-border/70 pt-3">
                                {error ? (
                                    <p id="conversation-reply-error" role="alert" className="flex gap-1.5 text-sm font-semibold text-red-500">
                                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                                        {error}
                                    </p>
                                ) : <span />}
                                <span className={`shrink-0 text-xs font-bold tabular-nums ${text.length >= 900 ? 'text-amber-500' : 'text-muted-foreground'}`} aria-live="polite">
                                    {1000 - text.length}
                                </span>
                            </div>
                        </div>
                    </form>
                </div>
                <div className="h-[var(--safe-area-bottom)] shrink-0 bg-card sm:hidden" aria-hidden="true" />
            </ModalContent>
        </Modal>
    );
}

export type CommentAction = { mode: 'edit' | 'delete'; comment: Comment } | null;

interface CommentActionDialogProps {
    action: CommentAction;
    onClose: () => void;
    onEdit: (comment: Comment, text: string) => Promise<void>;
    onDelete: (comment: Comment) => Promise<void>;
}

/** Replaces browser prompt/confirm with an accessible, theme-aware action dialog. */
export function CommentActionDialog({ action, onClose, onEdit, onDelete }: CommentActionDialogProps) {
    const [text, setText] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        setText(action?.comment.text || '');
        setError('');
    }, [action?.comment.id, action?.mode]);

    if (!action) return null;
    const isDelete = action.mode === 'delete';

    const handleConfirm = async (event: React.FormEvent) => {
        event.preventDefault();
        const trimmedText = text.trim();
        if ((!isDelete && !trimmedText) || isSaving) return;
        setIsSaving(true);
        setError('');
        try {
            if (isDelete) await onDelete(action.comment);
            else await onEdit(action.comment, trimmedText);
            onClose();
        } catch (actionError) {
            console.error(`Failed to ${action.mode} comment`, actionError);
            setError(`We couldn't ${action.mode} this reply. Please try again.`);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Modal isOpen onClose={isSaving ? () => undefined : onClose} ariaLabel={isDelete ? 'Delete reply' : 'Edit reply'} className="max-w-md">
            <ModalContent className="w-full max-w-md rounded-2xl bg-card">
                <form onSubmit={handleConfirm}>
                    <div className="p-5 sm:p-6">
                        <div className="mb-4 flex items-start gap-3">
                            <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${isDelete ? 'bg-red-500/12 text-red-500' : 'bg-primary/12 text-primary'}`}>
                                {isDelete ? <Trash2 className="h-5 w-5" aria-hidden="true" /> : <Pencil className="h-5 w-5" aria-hidden="true" />}
                            </div>
                            <div>
                                <h2 className="text-lg font-extrabold text-foreground">{isDelete ? 'Delete reply?' : 'Edit reply'}</h2>
                                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                                    {isDelete ? 'This reply will be removed from the conversation. This cannot be undone.' : 'Make your changes, then save the updated reply.'}
                                </p>
                            </div>
                        </div>
                        {!isDelete && (
                            <textarea
                                value={text}
                                onChange={(event) => setText(event.target.value)}
                                aria-label="Edit reply text"
                                maxLength={1000}
                                autoFocus
                                className="min-h-32 w-full resize-y rounded-xl border border-border bg-surface px-4 py-3 text-base leading-6 text-foreground outline-none focus:border-primary/55 focus:ring-4 focus:ring-primary/10"
                            />
                        )}
                        {error && <p role="alert" className="mt-3 flex items-center gap-2 text-sm font-semibold text-red-500"><AlertCircle className="h-4 w-4" />{error}</p>}
                    </div>
                    <div className="flex justify-end gap-3 border-t border-border bg-surface-raised px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pb-4">
                        <Button type="button" variant="ghost" onClick={onClose} disabled={isSaving} className="h-11 rounded-xl">Cancel</Button>
                        <Button type="submit" disabled={isSaving || (!isDelete && !text.trim())} className={`h-11 rounded-xl px-5 ${isDelete ? 'bg-red-600 text-white hover:bg-red-700' : ''}`}>
                            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : isDelete ? 'Delete' : 'Save changes'}
                        </Button>
                    </div>
                </form>
            </ModalContent>
        </Modal>
    );
}

export function conversationTargetFromDialog(dialog: {
    id: string;
    userId?: string;
    user: string;
    username?: string;
    userAvatar?: string;
    text: string;
    createdAt: string;
}): ConversationTarget {
    return {
        contentType: 'dialog',
        contentId: dialog.id,
        author: {
            userId: dialog.userId,
            displayName: dialog.user,
            username: dialog.username || dialog.user.toLowerCase().replace(/\s+/g, ''),
            avatar: dialog.userAvatar,
        },
        excerpt: dialog.text,
        createdAt: dialog.createdAt,
    };
}

export function conversationTargetFromReview(review: {
    id: string;
    isRetweet?: boolean;
    originalId?: string;
    userId?: string;
    userDisplayName: string;
    userUsername: string;
    userAvatar?: string;
    text: string;
    createdAt: string;
}): ConversationTarget {
    return {
        contentType: 'review',
        contentId: getCanonicalReviewId(review),
        author: {
            userId: review.userId,
            displayName: review.userDisplayName,
            username: review.userUsername,
            avatar: review.userAvatar,
        },
        excerpt: review.text,
        createdAt: review.createdAt,
    };
}

export function conversationTargetFromComment(
    comment: Comment,
    contentType: ConversationTarget['contentType'],
): ConversationTarget {
    return {
        contentType,
        contentId: comment.dialogId,
        parentCommentId: comment.id,
        author: {
            userId: comment.userId,
            displayName: comment.user,
            username: comment.username,
            avatar: comment.userAvatar,
        },
        excerpt: comment.text,
        createdAt: comment.createdAt,
    };
}
