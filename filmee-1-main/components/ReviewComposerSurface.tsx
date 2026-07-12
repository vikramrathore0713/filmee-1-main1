import React from 'react';
import { Check, Film, ShieldAlert } from 'lucide-react';

type ComposerMovie = {
    title: string;
    year?: string | number;
    poster?: string;
    backdrop?: string;
};

interface ReviewComposerSurfaceProps {
    movie: ComposerMovie;
    rating: number;
    onRatingChange: (rating: number) => void;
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

const verdicts = [
    {
        value: 1,
        number: '01',
        label: 'Terrible',
        description: 'It missed the mark.',
        selected: 'border-red-400/65 bg-red-500/[0.12] text-foreground',
        idle: 'hover:border-red-400/40 hover:bg-red-500/[0.06]',
    },
    {
        value: 2,
        number: '02',
        label: 'One-time watch',
        description: 'Worth a single sitting.',
        selected: 'border-amber-400/65 bg-amber-500/[0.12] text-foreground',
        idle: 'hover:border-amber-400/40 hover:bg-amber-500/[0.06]',
    },
    {
        value: 3,
        number: '03',
        label: 'Recommended',
        description: 'Easy to pass along.',
        selected: 'border-emerald-400/65 bg-emerald-500/[0.12] text-foreground',
        idle: 'hover:border-emerald-400/40 hover:bg-emerald-500/[0.06]',
    },
    {
        value: 4,
        number: '04',
        label: 'This is cinema',
        description: 'An unforgettable watch.',
        selected: 'border-cinema-cyan/65 bg-cinema-cyan/[0.11] text-foreground',
        idle: 'hover:border-cinema-cyan/40 hover:bg-cinema-cyan/[0.06]',
    },
] as const;

export function ReviewComposerSurface({
    movie,
    rating,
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

    return (
        <div className={isPage ? 'grid items-start gap-5 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-6' : 'space-y-5'}>
            <aside className={isPage ? 'space-y-4 lg:sticky lg:top-24' : ''}>
                <section
                    className={`relative isolate flex items-end overflow-hidden border border-white/10 bg-[#07101f] shadow-[0_24px_70px_rgba(0,0,0,0.28)] ${isPage
                        ? 'min-h-[14rem] rounded-2xl sm:min-h-[16rem] lg:min-h-[20rem]'
                        : 'min-h-[12rem] rounded-xl sm:min-h-[13rem]'
                        }`}
                    aria-label={`Reviewing ${movie.title}`}
                >
                    {movie.backdrop && (
                        <img
                            src={movie.backdrop}
                            alt=""
                            className="absolute inset-0 -z-20 h-full w-full object-cover opacity-75"
                        />
                    )}
                    <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(3,7,18,0.16)_0%,rgba(3,7,18,0.6)_48%,rgba(3,7,18,0.98)_100%)]" />
                    <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_82%_12%,rgba(34,211,238,0.18),transparent_38%)]" />

                    <div className="w-full p-4 sm:p-5">
                        <div className="flex min-w-0 items-end gap-4">
                            <div className={`shrink-0 overflow-hidden rounded-lg border border-white/20 bg-white/10 shadow-[0_14px_36px_rgba(0,0,0,0.45)] ${isPage ? 'h-28 w-[4.7rem] lg:h-32 lg:w-[5.35rem]' : 'h-24 w-16'}`}>
                                {movie.poster ? (
                                    <img src={movie.poster} alt={`${movie.title} poster`} className="h-full w-full object-cover" />
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center text-white/50">
                                        <Film className="h-7 w-7" aria-hidden="true" />
                                    </div>
                                )}
                            </div>
                            <div className="min-w-0 pb-1 text-white">
                                <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.2em] text-cyan-200/75">Now reviewing</p>
                                <h2 className={`${isPage ? 'text-xl lg:text-2xl' : 'text-xl'} line-clamp-2 font-extrabold leading-tight tracking-[-0.035em]`}>
                                    {movie.title}
                                </h2>
                                {movie.year && <p className="mt-1.5 text-sm font-semibold text-white/60">{movie.year}</p>}
                            </div>
                        </div>
                    </div>
                </section>

                {isPage && (
                    <div className="hidden rounded-2xl border border-border bg-card/80 p-4 shadow-sm backdrop-blur-xl lg:block">
                        <p className="section-eyebrow mb-3">A thoughtful take</p>
                        <p className="text-sm leading-6 text-muted-foreground">
                            Choose the verdict that feels right, then tell people what stayed with you.
                        </p>
                    </div>
                )}
            </aside>

            <section className="overflow-hidden rounded-2xl border border-border bg-card/90 shadow-[0_24px_80px_rgba(0,0,0,0.12)] backdrop-blur-xl">
                <fieldset className="border-b border-border p-4 sm:p-5 lg:p-6">
                    <legend className="sr-only">Choose your verdict</legend>
                    <div className="mb-4 flex items-end justify-between gap-4">
                        <div>
                            <p className="section-eyebrow mb-2 !text-cinema-cyan">Your verdict</p>
                            <p className="text-lg font-extrabold tracking-[-0.025em] text-foreground sm:text-xl">How did it land?</p>
                        </div>
                        <span className="shrink-0 text-xs font-bold text-muted-foreground">Choose one</span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {verdicts.map((verdict) => {
                            const selected = rating === verdict.value;
                            return (
                                <button
                                    key={verdict.value}
                                    type="button"
                                    aria-pressed={selected}
                                    aria-label={`${verdict.label}: ${verdict.description}`}
                                    disabled={disabled}
                                    onClick={() => onRatingChange(verdict.value)}
                                    className={`pressable group flex min-h-[4.5rem] items-center gap-3 rounded-xl border px-3.5 py-3 text-left disabled:cursor-not-allowed disabled:opacity-50 ${selected
                                        ? verdict.selected
                                        : `border-border bg-surface/65 text-foreground ${verdict.idle}`
                                        }`}
                                >
                                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-[0.65rem] font-black tabular-nums ${selected ? 'border-current/25 bg-current/10' : 'border-border bg-muted text-muted-foreground'}`}>
                                        {selected ? <Check className="h-4 w-4" aria-hidden="true" /> : verdict.number}
                                    </span>
                                    <span className="min-w-0">
                                        <span className="block text-sm font-extrabold tracking-[-0.015em]">{verdict.label}</span>
                                        <span className={`mt-0.5 block text-xs font-medium ${selected ? 'opacity-75' : 'text-muted-foreground'}`}>
                                            {verdict.description}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </fieldset>

                <div className="p-4 sm:p-5 lg:p-6">
                    <div className="mb-4 flex items-center gap-3">
                        <img
                            src={avatarSrc}
                            alt=""
                            className="h-10 w-10 rounded-full border border-border object-cover shadow-sm ring-2 ring-background"
                        />
                        <div className="min-w-0">
                            <p className="truncate text-sm font-extrabold text-foreground">Writing as {writerName}</p>
                            <p className="truncate text-xs font-semibold text-muted-foreground">
                                {username ? `@${username.replace(/^@/, '')}` : 'Your review will appear on your profile'}
                            </p>
                        </div>
                    </div>

                    <div className="rounded-xl border border-border bg-surface/70 p-4 shadow-inner transition-[border-color,box-shadow,background-color] focus-within:border-primary/50 focus-within:bg-surface-raised focus-within:ring-4 focus-within:ring-primary/10 sm:p-5">
                        <label htmlFor={`review-text-${mode}`} className="mb-2 block text-sm font-extrabold text-foreground">
                            Put the feeling into words
                        </label>
                        <textarea
                            id={`review-text-${mode}`}
                            value={text}
                            onChange={(event) => onTextChange(event.target.value)}
                            placeholder="What worked, what did not, and what stayed with you?"
                            aria-label="Review text"
                            className={`${isPage ? 'min-h-[15rem] sm:min-h-[17rem]' : 'min-h-[11rem] sm:min-h-[13rem]'} w-full resize-y bg-transparent text-base leading-7 text-foreground outline-none placeholder:text-muted-foreground/60`}
                            maxLength={3000}
                            autoFocus={autoFocus}
                            disabled={disabled}
                        />
                        <div className="mt-3 flex items-center justify-between gap-3 border-t border-border/70 pt-3 text-xs font-bold text-muted-foreground">
                            <span>{text.trim() ? 'Your perspective, in your voice.' : 'Start with the moment you remember most.'}</span>
                            <span className="shrink-0 tabular-nums" aria-label={`${text.length} of 3000 characters used`}>{text.length}/3000</span>
                        </div>
                    </div>

                    <button
                        type="button"
                        role="switch"
                        aria-checked={isSpoiler}
                        disabled={disabled}
                        onClick={() => onSpoilerChange(!isSpoiler)}
                        className={`pressable mt-4 flex min-h-[4.25rem] w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left disabled:cursor-not-allowed disabled:opacity-50 ${isSpoiler
                            ? 'border-amber-400/45 bg-amber-500/[0.09]'
                            : 'border-border bg-surface/55 hover:bg-muted/60'
                            }`}
                    >
                        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${isSpoiler ? 'bg-amber-500 text-black' : 'bg-muted text-muted-foreground'}`}>
                            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-sm font-extrabold text-foreground">Contains spoilers</span>
                            <span className="mt-0.5 block text-xs font-medium leading-5 text-muted-foreground">
                                Add a warning before readers see the full review.
                            </span>
                        </span>
                        <span className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${isSpoiler ? 'border-amber-400 bg-amber-400' : 'border-border bg-muted'}`} aria-hidden="true">
                            <span className={`absolute top-0.5 h-[1.125rem] w-[1.125rem] rounded-full bg-white shadow-sm transition-transform ${isSpoiler ? 'translate-x-[1.25rem]' : 'translate-x-0.5'}`} />
                        </span>
                    </button>
                </div>
            </section>
        </div>
    );
}
