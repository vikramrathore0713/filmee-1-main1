import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Loader2, X } from 'lucide-react';
import { Button } from '../components/ui';
import { mockDb, DEFAULT_AVATAR } from '../mockDb';
import { Dialog, Comment } from '../types';

export default function Reply() {
    const navigate = useNavigate();
    const location = useLocation();
    // replyingTo can be a Dialog (tweet) or a Comment
    const replyingTo = location.state?.replyingTo as (Dialog | Comment);
    const initialText = location.state?.initialText || '';

    const [text, setText] = useState(initialText);
    const [isPosting, setIsPosting] = useState(false);
    const [currentUser, setCurrentUser] = useState<any>(null);

    useEffect(() => {
        if (!replyingTo) {
            navigate('/home');
            return;
        }

        const fetchUser = async () => {
            try {
                const user = await mockDb.getMe();
                setCurrentUser(user);
            } catch (e) {
                console.error("Failed to fetch user", e);
            }
        };
        fetchUser();
    }, [replyingTo, navigate]);

    const handleSubmit = async () => {
        if (!text.trim() || !replyingTo) return;

        setIsPosting(true);
        try {
            // Determine dialogId and parentId
            let dialogId: string;
            let parentId: string | undefined;

            if ('dialogId' in replyingTo) {
                // It's a Comment
                dialogId = replyingTo.dialogId;
                parentId = replyingTo.id;
            } else {
                // It's a Dialog
                dialogId = replyingTo.id;
                parentId = undefined;
            }

            await mockDb.addComment(dialogId, text, parentId);
            navigate(-1); // Go back
        } catch (error) {
            console.error("Failed to reply:", error);
            alert("Failed to reply. Please try again.");
        } finally {
            setIsPosting(false);
        }
    };

    const avatarSrc = currentUser?.profileImageUrl || DEFAULT_AVATAR;

    if (!replyingTo) return null;

    return (
        <div className="flex min-h-dvh flex-col bg-background text-foreground">
            {/* Header */}
            <div className="sticky top-0 z-10 border-b border-border bg-background">
                <div className="mx-auto flex min-h-16 w-full max-w-[46rem] items-center justify-between px-4">
                    <div className="flex items-center gap-3">
                        <Button variant="ghost" size="icon" aria-label="Close reply" onClick={() => navigate(-1)} className="-ml-2">
                            <X className="w-5 h-5" />
                        </Button>
                        <h3 className="text-lg font-extrabold">Reply</h3>
                    </div>
                    <Button onClick={handleSubmit} disabled={!text.trim() || isPosting} className="h-10 rounded-xl px-5">
                        {isPosting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Reply'}
                    </Button>
                </div>
            </div>

            {/* Body */}
            <div className="mx-auto flex w-full max-w-[46rem] flex-1 flex-col p-4 sm:p-6">
                {/* Original Context (Tweet or Comment) */}
                <div className="flex gap-3 relative">
                    <div className="flex flex-col items-center">
                        <img
                            src={replyingTo.userAvatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${replyingTo.user}`}
                            alt={replyingTo.user}
                            className="h-10 w-10 rounded-full border border-border object-cover"
                        />
                        <div className="my-2 min-h-[20px] w-px grow bg-border"></div>
                    </div>
                    <div className="flex-1 pb-6">
                        <div className="flex items-center gap-1.5 text-sm mb-1">
                            <span className="font-bold text-foreground">{replyingTo.user}</span>
                            <span className="text-muted-foreground">@{replyingTo.username}</span>
                            <span className="text-muted-foreground">· {new Date(replyingTo.createdAt).toLocaleDateString()}</span>
                        </div>
                        <p className="text-[15px] leading-relaxed text-foreground/90">{replyingTo.text}</p>
                        <div className="mt-2 text-sm text-muted-foreground">
                            Replying to <span className="font-semibold text-primary">@{replyingTo.username}</span>
                        </div>
                    </div>
                </div>

                {/* Reply Input */}
                <div className="flex gap-3">
                    <div className="shrink-0">
                        <img
                            src={avatarSrc}
                            alt="avatar"
                            className="h-10 w-10 rounded-full border border-border object-cover"
                        />
                    </div>
                    <div className="flex-1 flex flex-col min-w-0">
                        <textarea
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            placeholder="Post your reply"
                            aria-label="Reply text"
                            className="mt-2 min-h-[180px] w-full resize-none border-none bg-transparent p-0 text-xl leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
                            autoFocus
                        />
                    </div>
                </div>
            </div>
        </div>
    );
}
