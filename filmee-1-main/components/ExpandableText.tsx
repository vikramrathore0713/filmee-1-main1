import React, { useState, useMemo, useLayoutEffect, useRef, useId } from 'react';
import { MentionText } from './MentionText';
import { MovieTag } from '../types';
import { useScrollDiagnosticState } from './ScrollDiagnostics';

interface ExpandableTextProps {
    text: string;
    movieTags?: MovieTag[];
    wordLimit?: number;
    className?: string;
    lineLimit?: number;
}

function LineClampedText({ text, movieTags, lineLimit = 6, className = '' }: ExpandableTextProps) {
    const [isExpanded, setIsExpanded] = useState(false);
    const [measurements, setMeasurements] = useState({ full: 0, collapsed: 0, overflows: false });
    const contentRef = useRef<HTMLSpanElement>(null);
    const contentId = useId();
    useScrollDiagnosticState('ExpandedReview', () => ({ contentId, expanded: isExpanded, textLength: text.length,
        reviewId: contentRef.current?.closest('[data-scroll-post-id]')?.getAttribute('data-scroll-post-id'), ...measurements }));

    useLayoutEffect(() => {
        const content = contentRef.current;
        if (!content) return;
        const measure = () => {
            const lineHeight = Number.parseFloat(window.getComputedStyle(content).lineHeight) || 28;
            const collapsed = lineHeight * lineLimit;
            const full = content.scrollHeight;
            setMeasurements(previous => previous.full === full && previous.collapsed === collapsed
                ? previous
                : { full, collapsed, overflows: full > collapsed + 1 });
        };
        setIsExpanded(false);
        measure();
        // Only observe the text area, not the feed or scroll position.
        const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : undefined;
        observer?.observe(content);
        window.addEventListener('resize', measure);
        return () => {
            observer?.disconnect();
            window.removeEventListener('resize', measure);
        };
    }, [text, lineLimit]);

    return (
        <span className={`feed-expandable block ${className}`}>
            <span
                id={contentId}
                ref={contentRef}
                className="block overflow-hidden motion-safe:transition-[max-height] motion-safe:duration-150 motion-safe:ease-out"
                style={{ maxHeight: isExpanded
                    ? measurements.full
                    : measurements.collapsed || `${lineLimit}lh` }}
            >
                <MentionText text={text} movieTags={movieTags} />
            </span>
            {measurements.overflows && (
                <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={contentId}
                    onClick={event => {
                        event.stopPropagation();
                        setIsExpanded(expanded => !expanded);
                    }}
                    className="pressable -my-1 inline-flex min-h-11 items-center rounded-md pr-2 text-[15px] font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                    {isExpanded ? 'Show less' : 'Show more'}
                </button>
            )}
        </span>
    );
}

/**
 * Renders text with a "Show more..." / "Show less" toggle when content exceeds wordLimit.
 * The toggle is styled inline with the text - same font, same size, just blue color.
 */
export function ExpandableText({
    lineLimit,
    ...props
}: ExpandableTextProps) {
    return lineLimit
        ? <LineClampedText {...props} lineLimit={lineLimit} />
        : <WordClampedText {...props} />;
}

function WordClampedText({
    text,
    movieTags = [],
    wordLimit = 100,
    className = ''
}: ExpandableTextProps) {
    const [isExpanded, setIsExpanded] = useState(false);

    // Split text into words and check if truncation is needed.
    const { needsTruncation, truncatedText } = useMemo(() => {
        if (!text) return { needsTruncation: false, truncatedText: '' };

        const allWords = [...text.matchAll(/\S+/g)];
        const shouldTruncate = allWords.length > wordLimit;

        if (shouldTruncate) {
            // Slice the original text so paragraph breaks survive the preview.
            const lastWord = allWords[wordLimit - 1];
            const truncated = lastWord ? text.slice(0, lastWord.index! + lastWord[0].length) : '';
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
