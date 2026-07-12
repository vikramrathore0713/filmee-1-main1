import React, { useState, useEffect } from 'react';
import { X, Loader2 } from 'lucide-react';
import { Modal, ModalContent, Button } from './ui';
import { Dialog } from '../types';
import { mockDb } from '../mockDb';
import { VerificationBadge } from './VerificationBadge';

interface ReplyDialogProps {
    isOpen: boolean;
    onClose: () => void;
    replyingTo: Dialog | null;
    initialText?: string;
    onReplyPosted: () => void;
}

export function ReplyDialog({ isOpen, onClose, replyingTo, initialText = '', onReplyPosted }: ReplyDialogProps) {
    const [text, setText] = useState('');
    const [isPosting, setIsPosting] = useState(false);
    const [replyToReviewCount, setReplyToReviewCount] = useState(0);

    useEffect(() => {
        if (isOpen) {
            setText(initialText);
            if (replyingTo?.username) {
                mockDb.getUserStats(replyingTo.username).then(stats => {
                    setReplyToReviewCount(stats.reviewsCount || 0);
                }).catch(() => setReplyToReviewCount(0));
            }
        }
    }, [isOpen, initialText, replyingTo]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!text.trim() || !replyingTo) return;

        setIsPosting(true);
        try {
            await mockDb.addComment(replyingTo.id, text);
            onReplyPosted();
            onClose();
        } catch (error) {
            console.error("Failed to reply:", error);
        } finally {
            setIsPosting(false);
        }
    };

    if (!replyingTo) return null;

    return (
        <Modal isOpen={isOpen} onClose={onClose} className="max-w-xl w-full">
            <ModalContent className="max-w-xl w-full p-0 overflow-hidden bg-background rounded-2xl border border-border">
                <div className="flex justify-between items-center p-4 border-b border-border">
                    <Button variant="ghost" size="icon" onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="w-5 h-5" /></Button>
                    <span className="font-bold text-blue-400 text-sm">Reply</span>
                </div>

                <div className="flex-1 overflow-y-auto p-4 min-h-0">
                    {/* Replying to Section */}
                    <div className="flex gap-3 relative">
                        <div className="flex flex-col items-center">
                            <img
                                src={replyingTo.userAvatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${replyingTo.user}`}
                                alt={replyingTo.user}
                                className="h-10 w-10 rounded-full border border-border object-cover"
                            />
                            <div className="w-0.5 bg-border grow my-2"></div>
                        </div>
                        <div className="flex-1 pb-6">
                            <div className="flex items-center gap-1.5 text-sm mb-1">
                                <span className="font-bold text-foreground">{replyingTo.user}</span>
                                <VerificationBadge reviewCount={replyToReviewCount} size={16} />
                                <span className="text-muted-foreground">@{replyingTo.username}</span>
                                <span className="text-muted-foreground">· {new Date(replyingTo.createdAt).toLocaleDateString()}</span>
                            </div>
                            <p className="text-foreground text-[15px]">{replyingTo.text}</p>
                            <div className="mt-2 text-muted-foreground text-sm">
                                Replying to <span className="text-blue-400">@{replyingTo.username}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Your Reply Section */}
                <div className="p-4 border-t border-border bg-transparent shrink-0">
                    <div className="flex gap-3">
                        <img
                            src={mockDb.currentUser?.profileImageUrl || `https://api.dicebear.com/7.x/thumbs/svg?seed=user`}
                            alt="Me"
                            className="h-10 w-10 rounded-full border border-border object-cover"
                        />
                        <div className="flex-1">
                            <form onSubmit={handleSubmit}>
                                <textarea
                                    value={text}
                                    onChange={(e) => setText(e.target.value)}
                                    placeholder="Post your reply"
                                    className="w-full min-h-[100px] p-2 border-0 focus:ring-0 resize-none text-lg outline-none bg-transparent text-foreground placeholder:text-muted-foreground"
                                    autoFocus
                                />
                                <div className="flex justify-end mt-2">
                                    <Button
                                        type="submit"
                                        disabled={!text.trim() || isPosting}
                                        className="bg-blue-500 hover:bg-blue-600 text-white rounded-full px-6 font-bold"
                                    >
                                        {isPosting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Reply'}
                                    </Button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            </ModalContent>
        </Modal>
    );
}
