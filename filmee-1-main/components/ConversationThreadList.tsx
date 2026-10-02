import React from 'react';
import { ChevronDown, ChevronUp, Heart, MessageCircle } from 'lucide-react';
import type { Comment } from '../types';
import { formatRelativeTime } from '../utils/dateUtils';
import { Dropdown } from './Dropdown';
import { ImageWithFallback } from './ImageWithFallback';
import { MentionText } from './MentionText';
import { VerificationBadge } from './VerificationBadge';

type Badge = 'bronze' | 'silver' | 'blue' | 'gold' | null;
type CommentTreeNode = Comment & { children: CommentTreeNode[]; parentMissing?: boolean };

type ConversationEntry = {
    node: CommentTreeNode;
    depth: number;
    parentUsername?: string;
    parentMissing?: boolean;
};

interface ConversationThreadListProps {
    comments: Comment[];
    commentReviewCounts: Record<string, number>;
    commentUserBadges: Record<string, Badge>;
    currentUserId?: string;
    currentUsername?: string;
    expandedThreadIds: Set<string>;
    onExpandedThreadIdsChange: (threadIds: Set<string>) => void;
    onReply: (comment: Comment) => void;
    onLike: (comment: Comment) => void;
    pendingLikeIds?: ReadonlySet<string>;
    onEdit: (comment: Comment) => void;
    onDelete: (comment: Comment) => void;
}

const buildCommentTree = (comments: Comment[]): CommentTreeNode[] => {
    const byId = new Map<string, CommentTreeNode>();
    const roots: CommentTreeNode[] = [];
    comments.forEach((comment) => byId.set(comment.id, { ...comment, children: [] }));
    comments.forEach((comment) => {
        const node = byId.get(comment.id)!;
        const parent = comment.parentId ? byId.get(comment.parentId) : undefined;
        if (parent) parent.children.push(node);
        else {
            node.parentMissing = Boolean(comment.parentId);
            roots.push(node);
        }
    });

    const sortChronologically = (nodes: CommentTreeNode[]) => {
        nodes.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        nodes.forEach((node) => sortChronologically(node.children));
    };
    sortChronologically(roots);
    return roots;
};

const flattenConversation = (
    node: CommentTreeNode,
    depth = 0,
    parentUsername?: string,
): ConversationEntry[] => [
    { node, depth, parentUsername, parentMissing: node.parentMissing },
    ...node.children.flatMap((child) => flattenConversation(child, depth + 1, node.username)),
];

export const findConversationRootId = (commentId: string, comments: Comment[]) => {
    const byId = new Map(comments.map((comment) => [comment.id, comment]));
    let current = byId.get(commentId);
    const visited = new Set<string>();

    while (current?.parentId && !visited.has(current.id)) {
        visited.add(current.id);
        const parent = byId.get(current.parentId);
        if (!parent) break;
        current = parent;
    }

    return current?.id || commentId;
};

export function ConversationThreadList({
    comments,
    commentReviewCounts,
    commentUserBadges,
    currentUserId,
    currentUsername,
    expandedThreadIds,
    onExpandedThreadIdsChange,
    onReply,
    onLike,
    pendingLikeIds,
    onEdit,
    onDelete,
}: ConversationThreadListProps) {
    const commentTree = React.useMemo(() => buildCommentTree(comments), [comments]);

    const renderComment = (entry: ConversationEntry, connectsToNext: boolean) => {
        const { node, depth, parentUsername, parentMissing } = entry;
        const ownsComment = Boolean(
            currentUserId
            && (node.userId ? node.userId === currentUserId : node.username === currentUsername),
        );
        const isLiked = node.likedBy?.includes(currentUserId || '') || false;

        return (
            <article
                key={node.id}
                id={`comment-${node.id}`}
                className="review-comment group/comment relative px-[var(--review-gutter)] py-3.5 transition-colors hover:bg-muted/[0.14] sm:rounded-xl"
                data-connects-to-next={connectsToNext ? 'true' : 'false'}
                data-reply-depth={depth}
                aria-label={`Reply by ${node.user}`}
            >
                <div className="grid min-w-0 grid-cols-[2.75rem_minmax(0,1fr)] gap-3">
                    <ImageWithFallback
                        src={node.userAvatar}
                        fallbackSrc={`https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(node.username || node.user)}`}
                        alt={node.user}
                        className="relative z-[1] h-11 w-11 rounded-full border border-border/80 bg-muted object-cover shadow-sm"
                    />
                    <div className="min-w-0">
                        <div className="flex min-w-0 items-start justify-between gap-1">
                            <div className="min-w-0 pb-1">
                                <span className="flex min-w-0 items-center gap-1.5">
                                    <span className="truncate text-sm font-extrabold tracking-[-0.015em] text-foreground">{node.user}</span>
                                    <span className="shrink-0"><VerificationBadge reviewCount={commentReviewCounts[node.username] || 0} type={commentUserBadges[node.username] || undefined} size={16} /></span>
                                </span>
                                <span className="flex min-w-0 items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                                    <span className="truncate">@{node.username}</span>
                                    <span aria-hidden="true" className="shrink-0">·</span>
                                    <time dateTime={node.createdAt} className="shrink-0">{formatRelativeTime(node.createdAt)}</time>
                                </span>
                            </div>
                            {ownsComment && (
                                <div className="-mr-2 -mt-2 shrink-0">
                                    <Dropdown onEdit={() => onEdit(node)} onDelete={() => onDelete(node)} />
                                </div>
                            )}
                        </div>
                        {(depth > 0 || parentMissing) && (
                            <p className="mb-1 text-[11px] font-semibold text-muted-foreground/90">
                                {parentMissing ? 'Replying to a deleted reply' : <>Replying to <span className="text-primary/90">@{parentUsername}</span></>}
                            </p>
                        )}
                        <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.55] text-foreground/90"><MentionText text={node.text} /></p>
                        <div className="mt-1.5 flex items-center gap-1">
                            <button type="button" aria-label={`Reply to ${node.user}`} className="pressable flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-bold text-muted-foreground hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60" onClick={() => onReply(node)}><MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /><span>Reply</span></button>
                            <button type="button" aria-label={`${isLiked ? 'Unlike' : 'Like'} ${node.user}'s comment. ${node.likes || 0} likes`} aria-pressed={isLiked} disabled={pendingLikeIds?.has(node.id)} aria-busy={pendingLikeIds?.has(node.id) || undefined} className={`pressable flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${isLiked ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`} onClick={() => onLike(node)}>
                                <Heart className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`} aria-hidden="true" />
                                <span className="tabular-nums">{node.likes || 0}</span>
                            </button>
                        </div>
                    </div>
                </div>
            </article>
        );
    };

    return (
        <div className="review-thread-list">
            {commentTree.map((root, threadIndex) => {
                const entries = flattenConversation(root);
                const isExpanded = expandedThreadIds.has(root.id);
                const visibleEntries = isExpanded ? entries : entries.slice(0, 3);
                const hiddenCount = entries.length - visibleEntries.length;
                const threadId = `conversation-thread-${threadIndex}-${root.id}`;

                return (
                    <section key={root.id} className="review-thread-group" aria-label={`Conversation started by ${root.user}`}>
                        <div id={threadId}>
                            {visibleEntries.map((entry, index) => {
                                const nextEntry = visibleEntries[index + 1];
                                return renderComment(entry, Boolean(nextEntry && nextEntry.node.parentId === entry.node.id));
                            })}
                        </div>
                        {entries.length > 3 && (
                            <button
                                type="button"
                                className="review-thread-toggle pressable flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-extrabold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                                aria-expanded={isExpanded}
                                aria-controls={threadId}
                                onClick={() => {
                                    const next = new Set(expandedThreadIds);
                                    if (next.has(root.id)) next.delete(root.id);
                                    else next.add(root.id);
                                    onExpandedThreadIdsChange(next);
                                }}
                            >
                                {isExpanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                                {isExpanded ? 'Hide replies' : `Show ${hiddenCount} more ${hiddenCount === 1 ? 'reply' : 'replies'}`}
                            </button>
                        )}
                    </section>
                );
            })}
        </div>
    );
}
