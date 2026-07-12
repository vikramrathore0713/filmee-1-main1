import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, Pencil, Trash2, X } from 'lucide-react';
import { Comment, ConversationReplyPosted, ConversationTarget } from '../types';
import { DEFAULT_AVATAR, mockDb } from '../mockDb';
import { Button, Modal, ModalContent } from './ui';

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
    const openerRef = useRef<HTMLElement | null>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        if (!isOpen) return;
        openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setText(target?.initialText || '');
        setError('');
        const frame = requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
        return () => cancelAnimationFrame(frame);
    }, [isOpen, target?.contentId, target?.parentCommentId, target?.initialText]);

    const closeAndRestoreFocus = () => {
        if (isPosting) return;
        onClose();
        requestAnimationFrame(() => openerRef.current?.focus({ preventScroll: true }));
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const trimmedText = text.trim();
        if (!trimmedText || !target || isPosting) return;

        setIsPosting(true);
        setError('');
        onOptimisticCountChange?.(1, target);
        try {
            const comment = await mockDb.addComment(target.contentId, trimmedText, target.parentCommentId);
            onReplyPosted?.(comment, target);
            onClose();
            requestAnimationFrame(() => openerRef.current?.focus({ preventScroll: true }));
        } catch (submitError) {
            onOptimisticCountChange?.(-1, target);
            console.error('Failed to post reply', submitError);
            setError('Your reply could not be posted. Check your connection and try again.');
        } finally {
            setIsPosting(false);
        }
    };

    if (!target) return null;

    return (
        <Modal
            isOpen={isOpen}
            onClose={closeAndRestoreFocus}
            ariaLabel={`Reply to ${target.author.displayName}`}
            className="flex h-full w-full items-end justify-center sm:h-auto sm:max-w-xl sm:items-center"
            fullScreen
        >
            <ModalContent className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col rounded-none border-x-0 border-b-0 bg-card sm:h-auto sm:max-h-[min(44rem,90dvh)] sm:max-w-xl sm:rounded-2xl sm:border">
                <header className="flex shrink-0 items-center justify-between border-b border-border bg-surface-raised px-3 pb-3 pt-[calc(.75rem+env(safe-area-inset-top))] sm:px-4 sm:py-3">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={closeAndRestoreFocus}
                        aria-label="Close reply composer"
                        className="h-11 w-11 rounded-full"
                    >
                        <X className="h-5 w-5" aria-hidden="true" />
                    </Button>
                    <div className="text-center">
                        <span className="section-eyebrow">Conversation</span>
                        <h2 className="text-base font-extrabold text-foreground">Write a reply</h2>
                    </div>
                    <Button
                        type="submit"
                        form="conversation-reply-form"
                        disabled={!text.trim() || isPosting}
                        className="h-10 rounded-xl px-4 font-extrabold"
                    >
                        {isPosting ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Posting reply" /> : 'Reply'}
                    </Button>
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
                    <div className="relative flex gap-3">
                        <div className="flex shrink-0 flex-col items-center">
                            <img
                                src={target.author.avatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(target.author.username || target.author.displayName)}`}
                                alt=""
                                className="h-10 w-10 rounded-full border border-border bg-muted object-cover"
                            />
                            <div className="my-2 w-px flex-1 bg-border" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1 pb-6">
                            <div className="mb-1 flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm">
                                <span className="truncate font-extrabold text-foreground">{target.author.displayName}</span>
                                <span className="truncate text-muted-foreground">@{target.author.username}</span>
                            </div>
                            <p className="line-clamp-5 whitespace-pre-wrap text-[15px] leading-6 text-foreground/90">{target.excerpt}</p>
                            <p className="mt-2 text-sm text-muted-foreground">
                                Replying to <span className="font-bold text-primary">@{target.author.username}</span>
                            </p>
                        </div>
                    </div>

                    <form id="conversation-reply-form" onSubmit={handleSubmit} className="flex gap-3">
                        <img
                            src={mockDb.currentUser?.profileImageUrl || DEFAULT_AVATAR}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded-full border border-border bg-muted object-cover"
                        />
                        <div className="min-w-0 flex-1">
                            <textarea
                                ref={textareaRef}
                                value={text}
                                onChange={(event) => {
                                    setText(event.target.value);
                                    if (error) setError('');
                                }}
                                placeholder="Post your reply"
                                aria-label="Reply text"
                                aria-describedby={error ? 'conversation-reply-error' : undefined}
                                maxLength={1000}
                                className="min-h-[10rem] w-full resize-none rounded-xl border border-border bg-surface px-4 py-3 text-lg leading-7 text-foreground outline-none transition focus:border-primary/55 focus:ring-4 focus:ring-primary/10 sm:min-h-[8rem]"
                            />
                            <div className="mt-2 flex min-h-6 items-start justify-between gap-3">
                                {error ? (
                                    <p id="conversation-reply-error" role="alert" className="flex gap-1.5 text-sm font-semibold text-red-500">
                                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                                        {error}
                                    </p>
                                ) : <span />}
                                <span className="shrink-0 text-xs font-bold tabular-nums text-muted-foreground">{text.length}/1000</span>
                            </div>
                        </div>
                    </form>
                </div>

                <div className="shrink-0 border-t border-border bg-surface-raised px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:hidden">
                    <Button
                        type="submit"
                        form="conversation-reply-form"
                        disabled={!text.trim() || isPosting}
                        className="h-12 w-full rounded-xl font-extrabold"
                    >
                        {isPosting ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Posting reply" /> : 'Post reply'}
                    </Button>
                </div>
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
    userId?: string;
    userDisplayName: string;
    userUsername: string;
    userAvatar?: string;
    text: string;
    createdAt: string;
}): ConversationTarget {
    return {
        contentType: 'review',
        contentId: review.id,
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
