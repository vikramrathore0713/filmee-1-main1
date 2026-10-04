import React from 'react';
import { useTextareaCaretVisibility } from '../hooks/useTextareaCaretVisibility';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, Film, Frown, Heart, Minus, ShieldAlert, Star } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReviewRatingMode } from '../types';
import { getReviewRatingAccent } from '../utils/reviewRating';
import { StarRatingInput, StarRatingDisplay } from './StarRating';
import {
    getReviewVerdictOption,
    REVIEW_VERDICT_OPTIONS,
    ReviewPrompt,
    ReviewVerdictValue,
} from '../utils/reviewVerdict';

type ComposerMovie = {
    title: string;
    year?: string | number;
    poster?: string;
    backdrop?: string;
};

interface ReviewComposerSurfaceProps {
    movie: ComposerMovie;
    rating: number;
    ratingMode?: ReviewRatingMode;
    onRatingChange: (rating: number, mode?: ReviewRatingMode) => void;
    text: string;
    onTextChange: (text: string) => void;
    isSpoiler: boolean;
    onSpoilerChange: (isSpoiler: boolean) => void;
    avatarSrc: string;
    displayName?: string;
    username?: string;
    mode?: 'page' | 'dialog';
    autoFocus?: boolean;
    disabled?: boolean;
}

const MAX_REVIEW_LENGTH = 3000;

const VERDICT_ICONS: Record<ReviewVerdictValue, LucideIcon> = {
    1: Frown,
    2: Minus,
    3: Heart,
    4: Star,
};

export function ReviewComposerSurface({
    movie,
    rating,
    ratingMode = 'reaction',
    onRatingChange,
    text,
    onTextChange,
    isSpoiler,
    onSpoilerChange,
    avatarSrc,
    displayName,
    username,
    mode = 'page',
    autoFocus = false,
    disabled = false,
}: ReviewComposerSurfaceProps) {
    const isPage = mode === 'page';
    const writerName = displayName || 'Filmee member';
    const verdictGroupName = React.useId();
    const textAreaId = `review-text-${mode}-${React.useId()}`;
    const textAreaRef = React.useRef<HTMLTextAreaElement>(null);
    const { schedule: scheduleCaretVisibility, reveal: revealWritingField } = useTextareaCaretVisibility(textAreaRef, text);
    const prefersReducedMotion = useReducedMotion();
    const [isWriting, setIsWriting] = React.useState(false);
    const selectedVerdict = ratingMode === 'reaction' ? getReviewVerdictOption(rating) : null;
    const selectedAccent = rating ? getReviewRatingAccent(rating, ratingMode) : null;

    const resizeTextArea = React.useCallback(() => {
        const textArea = textAreaRef.current;
        if (!textArea) return;

        const isLargePage = isPage
            && typeof window !== 'undefined'
            && typeof window.matchMedia === 'function'
            && window.matchMedia('(min-width: 1024px)').matches;
        const minimumHeight = isLargePage ? 144 : 76;
        const maximumHeight = isLargePage ? 384 : 256;
        textArea.style.height = '0px';
        textArea.style.height = `${Math.min(Math.max(textArea.scrollHeight, minimumHeight), maximumHeight)}px`;
    }, [isPage]);

    React.useLayoutEffect(() => {
        resizeTextArea();
    }, [resizeTextArea, text]);

    React.useEffect(() => {
        window.addEventListener('resize', resizeTextArea);
        return () => window.removeEventListener('resize', resizeTextArea);
    }, [resizeTextArea]);

    const handleVerdictChange = (value: ReviewVerdictValue) => {
        onRatingChange(value);

        if (!prefersReducedMotion && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(8);
        }
    };

    const handlePromptClick = (prompt: ReviewPrompt) => {
        const separator = text.trim().length > 0 ? '\n\n' : '';
        const nextText = `${text.trimEnd()}${separator}${prompt.starter}`.slice(0, MAX_REVIEW_LENGTH);
        onTextChange(nextText);

        requestAnimationFrame(() => {
            const textArea = textAreaRef.current;
            if (!textArea) return;
            textArea.focus();
            textArea.setSelectionRange(nextText.length, nextText.length);
            resizeTextArea();
        });
    };

    const springTransition = prefersReducedMotion
        ? { duration: 0 }
        : { type: 'spring' as const, stiffness: 440, damping: 32, mass: 0.55 };

    return (
        <div
            role="region"
            aria-label={isPage ? 'Full review composer' : 'Quick review composer'}
            data-review-composer-mode={mode}
            className={isPage
                ? 'grid min-h-0 items-start gap-2 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-5'
                : 'quick-review-composer grid min-h-0 items-start gap-2'}
        >
            <motion.aside
                animate={{ opacity: isWriting ? 0.82 : 1, scale: isWriting && !prefersReducedMotion ? 0.992 : 1 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                className={isPage ? 'space-y-4 lg:sticky lg:top-20' : ''}
            >
                <section
                    className={`relative isolate flex overflow-hidden border border-white/10 bg-[#07101f] shadow-[0_22px_70px_rgba(0,0,0,0.28)] ${isPage
                        ? 'min-h-[6.75rem] items-end rounded-2xl lg:min-h-[21rem]'
                        : 'quick-review-hero min-h-[6.5rem] items-end rounded-2xl'
                        }`}
                    aria-label={`Reviewing ${movie.title}`}
                >
                    {movie.backdrop && (
                        <img
                            src={movie.backdrop}
                            alt=""
                            className="absolute inset-0 -z-30 h-full w-full scale-[1.02] object-cover opacity-80"
                        />
                    )}
                    <div className="absolute inset-0 -z-20 bg-[linear-gradient(180deg,rgba(3,7,18,0.12)_0%,rgba(3,7,18,0.58)_48%,rgba(3,7,18,0.98)_100%)]" />
                    <AnimatePresence initial={false} mode="popLayout">
                        <motion.div
                            key={selectedVerdict?.value ?? 'neutral'}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: prefersReducedMotion ? 0 : 0.34 }}
                            className="absolute inset-0 -z-10"
                            style={{
                                background: selectedVerdict?.ambientGradient
                                    ?? 'radial-gradient(circle at 78% 10%, rgba(34,211,238,0.24), transparent 46%)',
                            }}
                            aria-hidden="true"
                        />
                    </AnimatePresence>

                    <div className={isPage ? 'w-full p-2.5 sm:p-4 lg:p-5' : 'quick-review-hero-content w-full p-2.5'}>
                        <div className="flex min-w-0 items-end gap-3 lg:gap-4">
                            <motion.div
                                initial={prefersReducedMotion ? false : { y: 8, opacity: 0 }}
                                animate={{ y: 0, opacity: 1 }}
                                transition={springTransition}
                                className={`poster-depth shrink-0 overflow-hidden border border-white/20 bg-white/10 ${isPage
                                    ? 'h-16 w-[2.7rem] rounded-lg sm:h-20 sm:w-[3.35rem] lg:h-36 lg:w-24 lg:rounded-xl'
                                    : 'quick-review-poster h-16 w-[2.7rem] rounded-lg'
                                    }`}
                            >
                                {movie.poster ? (
                                    <img src={movie.poster} alt={`${movie.title} poster`} className="h-full w-full object-cover" />
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center text-white/50">
                                        <Film className="h-7 w-7" aria-hidden="true" />
                                    </div>
                                )}
                            </motion.div>

                            <div className="min-w-0 flex-1 pb-0.5 text-white sm:pb-1">
                                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                                    <p className="text-[0.58rem] font-black uppercase tracking-[0.2em] text-cyan-100/75">
                                        Now reviewing
                                    </p>
                                    {ratingMode === 'stars' && rating > 0 && <StarRatingDisplay rating={rating} />}
                                    {selectedVerdict && (
                                        <motion.span
                                            key={selectedVerdict.value}
                                            initial={{ opacity: 0, y: 4 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            transition={springTransition}
                                            className="rounded-full border border-white/15 bg-black/25 px-2 py-0.5 text-[0.58rem] font-extrabold text-white/90 backdrop-blur-md"
                                            aria-live="polite"
                                        >
                                            {selectedVerdict.label}
                                        </motion.span>
                                    )}
                                </div>
                                <h2 className={`${isPage ? 'text-lg lg:text-2xl' : 'quick-review-title text-base'} line-clamp-2 font-extrabold leading-tight tracking-[-0.035em]`}>
                                    {movie.title}
                                </h2>
                                {movie.year && <p className={`mt-1 font-semibold text-white/60 ${isPage ? 'text-[0.7rem] sm:text-xs' : 'text-[0.7rem]'}`}>{movie.year}</p>}
                            </div>
                        </div>
                    </div>
                </section>

                {isPage && (
                    <div className="hidden rounded-2xl border border-border bg-card/80 p-4 shadow-sm backdrop-blur-xl lg:block">
                        <p className="section-eyebrow mb-3">A thoughtful take</p>
                        <p className="text-sm leading-6 text-muted-foreground">
                            Start with the feeling. The details can follow once you find your angle.
                        </p>
                    </div>
                )}
            </motion.aside>

            <section className={`relative isolate flex min-h-0 flex-col overflow-hidden rounded-2xl border bg-card/92 shadow-[0_22px_70px_rgba(0,0,0,0.12)] backdrop-blur-xl transition-[border-color,box-shadow] duration-200 ${isWriting
                ? 'border-primary/45 ring-4 ring-primary/[0.07]'
                : 'border-border'
                }`}
                style={selectedAccent ? {
                    borderColor: `${selectedAccent}52`,
                    boxShadow: `0 22px 70px rgba(0,0,0,0.12), 0 0 42px ${selectedAccent}16`,
                } : undefined}
            >
                <AnimatePresence initial={false} mode="popLayout">
                    {selectedVerdict && (
                        <motion.div
                            key={`composer-${selectedVerdict.value}`}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 0.34 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: prefersReducedMotion ? 0 : 0.32 }}
                            className="pointer-events-none absolute inset-0 z-0"
                            style={{ background: selectedVerdict.ambientGradient }}
                            aria-hidden="true"
                        />
                    )}
                </AnimatePresence>
                <motion.fieldset
                    animate={{ opacity: isWriting ? 0.88 : 1 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                    className="relative z-10 border-b border-border/80 bg-card/45 p-2.5 backdrop-blur-sm sm:p-4"
                >
                    <legend className="sr-only">Choose your rating</legend>
                    <div className="mb-2 flex items-center sm:mb-3">
                        <p className="text-sm font-extrabold tracking-[-0.02em] text-foreground sm:text-base">How did it leave you?</p>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 min-[360px]:grid-cols-4 sm:gap-2.5">
                        {REVIEW_VERDICT_OPTIONS.map((verdict) => {
                            const selected = ratingMode === 'reaction' && rating === verdict.value;
                            const VerdictIcon = VERDICT_ICONS[verdict.value];
                            return (
                                <motion.label
                                    key={verdict.value}
                                    tabIndex={-1}
                                    layout={!prefersReducedMotion}
                                    animate={{
                                        y: selected && !prefersReducedMotion ? -2 : 0,
                                        scale: selected && !prefersReducedMotion ? 1.012 : 1,
                                    }}
                                    whileTap={disabled || prefersReducedMotion ? undefined : { scale: 0.975 }}
                                    transition={springTransition}
                                    className={`group relative flex min-h-[4.75rem] cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border px-2 py-2 text-center transition-[border-color,background-color,box-shadow,opacity,filter] duration-150 focus-within:outline-none focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 focus-within:ring-offset-card sm:min-h-[5.25rem] sm:gap-2 sm:px-3 ${disabled ? 'cursor-not-allowed opacity-50' : ''} ${selectedVerdict && !selected ? 'opacity-75 saturate-[0.72] hover:opacity-100 hover:saturate-100' : ''} ${selected
                                        ? verdict.selectedClassName
                                        : verdict.idleClassName
                                        }`}
                                >
                                    <input
                                        type="radio"
                                        name={verdictGroupName}
                                        value={verdict.value}
                                        checked={selected}
                                        disabled={disabled}
                                        onChange={() => handleVerdictChange(verdict.value)}
                                        className="sr-only"
                                        aria-label={`${verdict.label}: ${verdict.description}`}
                                    />
                                    {selected && (
                                        <motion.span
                                            initial={{ opacity: 0, scale: 0.55, rotate: -14 }}
                                            animate={{ opacity: 1, scale: 1, rotate: 0 }}
                                            transition={springTransition}
                                            className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-white text-slate-950 shadow-[0_4px_14px_rgba(255,255,255,0.25)]"
                                            aria-hidden="true"
                                        >
                                            <Check className="h-3 w-3" strokeWidth={3.5} />
                                        </motion.span>
                                    )}
                                    <motion.span
                                        animate={{
                                            scale: selected && !prefersReducedMotion ? [1, 0.88, 1.08, 1] : 1,
                                            rotate: selected && !prefersReducedMotion ? [0, -4, 3, 0] : 0,
                                        }}
                                        transition={{ duration: prefersReducedMotion ? 0 : 0.24 }}
                                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border sm:h-10 sm:w-10"
                                        style={{
                                            color: verdict.accent,
                                            borderColor: `${verdict.accent}66`,
                                            background: `color-mix(in srgb, ${verdict.accent} 14%, transparent)`,
                                            boxShadow: selected ? `0 0 26px ${verdict.accent}66` : `0 8px 20px ${verdict.accent}18`,
                                        }}
                                        aria-hidden="true"
                                    >
                                        <VerdictIcon
                                            className="h-4.5 w-4.5 sm:h-5 sm:w-5"
                                            strokeWidth={2.4}
                                            fill={verdict.icon === 'star' && selected ? 'currentColor' : 'none'}
                                        />
                                    </motion.span>
                                    <span className="min-w-0 leading-none">
                                        <span className="block text-[0.7rem] font-black leading-tight tracking-[-0.02em] min-[360px]:text-[0.64rem] sm:text-xs">{verdict.label}</span>
                                        <span className={`mt-1 hidden text-[0.65rem] font-medium leading-tight lg:block ${selected ? 'opacity-75' : 'text-muted-foreground'}`}>
                                            {verdict.description}
                                        </span>
                                    </span>
                                </motion.label>
                            );
                        })}
                    </div>
                    <div className="rating-method-divider">OR</div>
                    <StarRatingInput value={ratingMode === 'stars' ? rating : 0}
                        onChange={nextRating => onRatingChange(nextRating, 'stars')} disabled={disabled} />
                </motion.fieldset>

                <AnimatePresence initial={false}>
                    {selectedVerdict && (
                        <motion.div
                            key={selectedVerdict.value}
                            role="region"
                            aria-label="Review prompts"
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: [0.2, 0.8, 0.2, 1] }}
                            className="relative z-10 overflow-hidden border-b border-border/80 bg-card/52 backdrop-blur-sm"
                        >
                            <div className="px-2.5 py-2 sm:px-4 sm:py-3">
                                <div className="mb-2 flex items-center gap-1.5 text-[0.64rem] font-extrabold text-muted-foreground">
                                    <span>Make it personal</span>
                                    <span className="hidden font-semibold opacity-65 sm:inline">Pick a thought to begin</span>
                                </div>
                                <div className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                    {selectedVerdict.prompts.map((prompt) => (
                                        <motion.button
                                            key={prompt.label}
                                            type="button"
                                            disabled={disabled || text.length >= MAX_REVIEW_LENGTH}
                                            onClick={() => handlePromptClick(prompt)}
                                            whileTap={disabled || prefersReducedMotion ? undefined : { scale: 0.97 }}
                                            transition={springTransition}
                                            className="min-h-11 shrink-0 rounded-full border border-border bg-card px-3.5 text-[0.68rem] font-extrabold text-foreground shadow-sm transition-colors hover:border-primary/35 hover:bg-primary/[0.06] disabled:cursor-not-allowed disabled:opacity-50 sm:text-xs"
                                        >
                                            {prompt.label}
                                        </motion.button>
                                    ))}
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                <div className="relative z-10 bg-card/62 p-2.5 backdrop-blur-sm sm:p-4">
                    <div className="mb-2 flex items-center gap-2 sm:mb-3 sm:gap-3">
                        <img
                            src={avatarSrc}
                            alt=""
                            className="h-8 w-8 rounded-full border border-border object-cover shadow-sm ring-2 ring-background sm:h-9 sm:w-9"
                        />
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-extrabold text-foreground">Writing as {writerName}</p>
                            <p className="hidden truncate text-[0.65rem] font-semibold text-muted-foreground sm:block">
                                {username ? `@${username.replace(/^@/, '')}` : 'Your review will appear on your profile'}
                            </p>
                        </div>
                        {isWriting && (
                            <motion.span
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                className="hidden rounded-full bg-primary/[0.09] px-2.5 py-1 text-[0.62rem] font-extrabold text-primary sm:block"
                            >
                                Focus mode
                            </motion.span>
                        )}
                    </div>

                    <button
                        type="button"
                        role="switch"
                        aria-checked={isSpoiler}
                        disabled={disabled}
                        onClick={() => onSpoilerChange(!isSpoiler)}
                        className={`pressable flex min-h-11 w-full items-center gap-2.5 rounded-xl border px-2.5 py-1.5 text-left disabled:cursor-not-allowed disabled:opacity-50 sm:px-3 ${isSpoiler
                            ? 'border-primary/50 bg-primary/[0.10]'
                            : 'border-border bg-surface/55 hover:bg-muted/60'
                            }`}
                    >
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isSpoiler ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted text-muted-foreground'}`}>
                            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-xs font-extrabold text-foreground sm:text-sm">Contains spoilers</span>
                            <span className="mt-0.5 hidden text-[0.65rem] font-medium leading-4 text-muted-foreground sm:block">
                                Readers will see a warning before your review.
                            </span>
                        </span>
                        <span className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${isSpoiler ? 'border-primary bg-primary' : 'border-border bg-muted'}`} aria-hidden="true">
                            <motion.span
                                className="absolute left-0.5 top-0.5 h-[1.125rem] w-[1.125rem] rounded-full bg-white shadow-sm"
                                animate={{ x: isSpoiler ? 20 : 0 }}
                                transition={springTransition}
                            />
                        </span>
                    </button>

                    <div className="mt-2 rounded-xl border border-border bg-surface/70 p-2.5 shadow-inner transition-[border-color,box-shadow,background-color] focus-within:border-primary/50 focus-within:bg-surface-raised focus-within:ring-4 focus-within:ring-primary/10 sm:mt-3 sm:p-3">
                        <div className="mb-1.5 flex items-center justify-between gap-3">
                            <label htmlFor={textAreaId} className="block text-xs font-extrabold text-foreground sm:text-sm">
                                Your review
                            </label>
                            <span className="shrink-0 text-[0.62rem] font-bold tabular-nums text-muted-foreground" aria-label={`${text.length} of ${MAX_REVIEW_LENGTH} characters used`}>
                                {text.length}/{MAX_REVIEW_LENGTH}
                            </span>
                        </div>
                        <textarea
                            ref={textAreaRef}
                            id={textAreaId}
                            value={text}
                            onChange={(event) => onTextChange(event.target.value)}
                            onInput={() => { resizeTextArea(); scheduleCaretVisibility(); }}
                            onSelect={scheduleCaretVisibility}
                            onFocus={() => { setIsWriting(true); revealWritingField(); }}
                            onBlur={() => setIsWriting(false)}
                            placeholder="What worked, what did not, and what stayed with you?"
                            aria-label="Review text"
                            className="min-h-[4.75rem] max-h-64 w-full resize-none overflow-y-auto bg-transparent text-base leading-6 text-foreground outline-none placeholder:text-muted-foreground/60 lg:min-h-[9rem] lg:max-h-96"
                            maxLength={MAX_REVIEW_LENGTH}
                            autoFocus={autoFocus}
                            disabled={disabled}
                        />
                    </div>
                </div>
            </section>
        </div>
    );
}
