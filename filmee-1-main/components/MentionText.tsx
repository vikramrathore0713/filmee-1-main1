import React from 'react';
import { useNavigate } from 'react-router-dom';
import { MovieTag } from '../types';

interface MentionTextProps {
    text: string;
    movieTags?: MovieTag[];
    className?: string;
}

/**
 * Renders text with clickable elements:
 * - User mentions (@username) navigate to user profiles (blue)
 * - Movie titles from movieTags are rendered as clickable links (cyan)
 */
export function MentionText({ text, movieTags = [], className = '' }: MentionTextProps) {
    const navigate = useNavigate();

    if (!text) return null;

    // Start with the full text
    let remainingText = text;
    const parts: React.ReactNode[] = [];
    let keyIndex = 0;

    // Process text to find @mentions and movie titles
    while (remainingText.length > 0) {
        // Find the next @mention
        const mentionMatch = remainingText.match(/@([a-zA-Z0-9_]+)/);

        // Find the next movie title from movieTags
        let earliestMovieMatch: { index: number; movie: MovieTag; matchedText: string } | null = null;

        for (const movie of movieTags) {
            // Use displayTitle if available, otherwise construct it
            const displayTitle = movie.displayTitle || (movie.year ? `${movie.title} (${movie.year})` : movie.title);
            const index = remainingText.indexOf(displayTitle);

            if (index !== -1 && (earliestMovieMatch === null || index < earliestMovieMatch.index)) {
                earliestMovieMatch = { index, movie, matchedText: displayTitle };
            }
        }

        // Determine which comes first: @mention or movie title
        const mentionIndex = mentionMatch ? mentionMatch.index! : Infinity;
        const movieIndex = earliestMovieMatch ? earliestMovieMatch.index : Infinity;

        if (mentionIndex === Infinity && movieIndex === Infinity) {
            // No more matches, add remaining text
            parts.push(remainingText);
            break;
        }

        if (mentionIndex < movieIndex) {
            // @mention comes first
            const matchIndex = mentionMatch!.index!;
            const matchText = mentionMatch![0];
            const username = mentionMatch![1];

            // Add text before the mention
            if (matchIndex > 0) {
                parts.push(remainingText.substring(0, matchIndex));
            }

            // Add the clickable mention
            parts.push(
                <button
                    key={`mention-${keyIndex++}`}
                    type="button"
                    className="inline rounded-sm border-0 bg-transparent p-0 align-baseline font-semibold text-primary hover:text-primary/80 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/profile/${username}`);
                    }}
                >
                    @{username}
                </button>
            );

            remainingText = remainingText.substring(matchIndex + matchText.length);
        } else {
            // Movie title comes first
            const { index, movie, matchedText } = earliestMovieMatch!;

            // Add text before the movie title
            if (index > 0) {
                parts.push(remainingText.substring(0, index));
            }

            // Add the clickable movie title
            parts.push(
                <button
                    key={`movie-${keyIndex++}`}
                    type="button"
                    className="inline rounded-sm border-0 bg-transparent p-0 align-baseline font-semibold text-primary hover:text-primary/80 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/${movie.media_type}/${movie.id}`);
                    }}
                    title={`Go to ${movie.title}`}
                >
                    {matchedText}
                </button>
            );

            remainingText = remainingText.substring(index + matchedText.length);
        }
    }

    // If no special formatting was applied, return plain text
    if (parts.length === 0) {
        return <span className={`whitespace-pre-wrap ${className}`}>{text}</span>;
    }

    return <span className={`whitespace-pre-wrap ${className}`}>{parts}</span>;
}
