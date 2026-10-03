import React from 'react';
import { Clapperboard, MessageSquareText, PenLine, Plus } from 'lucide-react';
import { ImageWithFallback } from './ImageWithFallback';

interface HomeWatchComposerProps {
    avatar?: string;
    username?: string;
    onCompose: (kind: 'review' | 'dialog') => void;
}

export function HomeWatchComposer({ avatar, username, onCompose }: HomeWatchComposerProps) {
    const fallback = `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(username || 'filmee')}`;

    return (
        <section className="home-watch-composer" aria-labelledby="home-watch-prompt">
            <button type="button" className="home-watch-prompt" onClick={() => onCompose('review')}>
                <span className="home-watch-avatar">
                    <ImageWithFallback src={avatar} fallbackSrc={fallback} alt="" className="h-full w-full object-cover" />
                </span>
                <span className="min-w-0 flex-1 text-left">
                    <span id="home-watch-prompt" className="block text-[1.05rem] font-bold tracking-[-0.025em] text-[color:var(--cinema-ink,#f4efe7)]">What did you watch?</span>
                    <span className="mt-0.5 block text-xs font-medium text-[color:var(--cinema-secondary,#aaa3ae)]">Find a film, leave a verdict, or start a conversation.</span>
                </span>
                <span className="home-watch-add" aria-hidden="true"><Plus className="h-5 w-5" /></span>
            </button>

            <div className="home-watch-actions" aria-label="Create on FILMEE">
                <button type="button" onClick={() => onCompose('review')}>
                    <PenLine className="h-4 w-4" aria-hidden="true" />
                    Review
                </button>
                <button type="button" onClick={() => onCompose('dialog')}>
                    <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                    Discuss
                </button>
                <button type="button" onClick={() => onCompose('review')}>
                    <Clapperboard className="h-4 w-4" aria-hidden="true" />
                    Log a film
                </button>
            </div>
        </section>
    );
}

