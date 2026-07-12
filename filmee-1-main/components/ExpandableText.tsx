import React, { useState, useMemo } from 'react';
import { MentionText } from './MentionText';
import { MovieTag } from '../types';

interface ExpandableTextProps {
    text: string;
    movieTags?: MovieTag[];
    wordLimit?: number;
    className?: string;
}

/**
 * Renders text with a "Show more..." / "Show less" toggle when content exceeds wordLimit.
 * The toggle is styled inline with the text - same font, same size, just blue color.
 */
export function ExpandableText({
    text,
    movieTags = [],
    wordLimit = 100,
    className = ''
}: ExpandableTextProps) {
    const [isExpanded, setIsExpanded] = useState(false);

    // Split text into words and check if truncation is needed.
    const { needsTruncation, truncatedText } = useMemo(() => {
        if (!text) return { needsTruncation: false, truncatedText: '' };

        const allWords = text.split(/\s+/).filter(word => word.length > 0);
        const shouldTruncate = allWords.length > wordLimit;

        if (shouldTruncate) {
            // Take first wordLimit words and join them back
            const truncated = allWords.slice(0, wordLimit).join(' ');
            return {
                needsTruncation: true,
                truncatedText: truncated
            };
        }

        return { needsTruncation: false, truncatedText: text };
    }, [text, wordLimit]);

    // If no truncation needed, just render the text normally
    if (!needsTruncation) {
        return <MentionText text={text} movieTags={movieTags} className={className} />;
    }

    const toggleExpanded = (event: React.MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        setIsExpanded((expanded) => !expanded);
    };

    // Keep the toggle a real control so it works for touch, keyboard and screen readers.
    return (
        <span className={className}>
            <MentionText text={isExpanded ? text : `${truncatedText}…`} movieTags={movieTags} />
            {' '}
            <button
                type="button"
                aria-expanded={isExpanded}
                onClick={toggleExpanded}
                className="pressable -my-2 inline-flex min-h-11 items-center rounded-md px-1 font-bold text-primary hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
                {isExpanded ? 'Show less' : 'Show more'}
            </button>
        </span>
    );
}
