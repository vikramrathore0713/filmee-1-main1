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
    const verdictGroupName = React.useId();

    return (
        <div className={isPage
            ? 'grid min-h-0 items-start gap-2 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-5'
            : 'grid min-h-0 items-start gap-2 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4'}
        >
            <aside className={isPage ? 'space-y-4 lg:sticky lg:top-20' : ''}>
                <section
                    className={`relative isolate flex min-h-14 items-center overflow-hidden border border-white/10 bg-[#07101f] shadow-[0_18px_50px_rgba(0,0,0,0.24)] ${isPage
                        ? 'rounded-xl lg:min-h-[20rem] lg:items-end lg:rounded-2xl'
                        : 'rounded-xl sm:min-h-[18rem] sm:items-end'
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

                    <div className="w-full p-2 sm:p-3 lg:p-5">
                        <div className="flex min-w-0 items-center gap-2.5 sm:items-end sm:gap-3 lg:gap-4">
                            <div className={`h-10 w-7 shrink-0 overflow-hidden rounded-md border border-white/20 bg-white/10 shadow-[0_10px_28px_rgba(0,0,0,0.42)] ${isPage
                                ? 'lg:h-32 lg:w-[5.35rem] lg:rounded-lg'
                                : 'sm:h-24 sm:w-16 sm:rounded-lg'
                                }`}
                            >
                                {movie.poster ? (
                                    <img src={movie.poster} alt={`${movie.title} poster`} className="h-full w-full object-cover" />
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center text-white/50">
                                        <Film className="h-7 w-7" aria-hidden="true" />
                                    </div>
                                )}
                            </div>
                            <div className="min-w-0 text-white sm:pb-1">
                                <p className="mb-0.5 text-[0.55rem] font-black uppercase tracking-[0.18em] text-cyan-200/75 sm:mb-1.5 sm:text-[0.6rem]">Now reviewing</p>
                                <h2 className={`${isPage ? 'text-sm lg:text-2xl' : 'text-sm sm:text-lg'} line-clamp-2 font-extrabold leading-tight tracking-[-0.035em]`}>
                                    {movie.title}
                                </h2>
                                {movie.year && <p className="mt-0.5 text-[0.65rem] font-semibold text-white/60 sm:mt-1 sm:text-xs">{movie.year}</p>}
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

            <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card/90 shadow-[0_20px_65px_rgba(0,0,0,0.11)] backdrop-blur-xl lg:rounded-2xl">
                <fieldset className="border-b border-border p-2 sm:p-3 lg:p-4">
                    <legend className="sr-only">Choose your verdict</legend>
                    <div className="mb-1.5 flex items-center justify-between gap-3 sm:mb-2.5">
                        <p className="text-xs font-extrabold tracking-[-0.015em] text-foreground sm:text-sm">
                            <span className="mr-1.5 text-cinema-cyan">Your verdict</span>
                            <span className="hidden sm:inline text-muted-foreground">How did it land?</span>
                        </p>
                        <span className="shrink-0 text-[0.65rem] font-bold text-muted-foreground">Choose one</span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
                        {verdicts.map((verdict) => {
                            const selected = rating === verdict.value;
                            return (
                                <label
                                    key={verdict.value}
                                    className={`pressable group relative flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-left focus-within:outline-none focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 focus-within:ring-offset-card sm:min-h-[3.5rem] sm:gap-2.5 sm:px-2.5 ${disabled ? 'cursor-not-allowed opacity-50' : ''} ${selected
                                        ? verdict.selected
                                        : `border-border bg-surface/65 text-foreground ${verdict.idle}`
                                        }`}
                                >
                                    <input
                                        type="radio"
                                        name={verdictGroupName}
                                        value={verdict.value}
                                        checked={selected}
                                        disabled={disabled}
                                        onChange={() => onRatingChange(verdict.value)}
                                        className="sr-only"
                                        aria-label={`${verdict.label}: ${verdict.description}`}
                                    />
                                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-[0.58rem] font-black tabular-nums sm:h-8 sm:w-8 ${selected ? 'border-current/25 bg-current/10 shadow-sm' : 'border-border bg-muted text-muted-foreground'}`}>
                                        {selected ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : verdict.number}
                                    </span>
                                    <span className="min-w-0">
                                        <span className="block text-[0.68rem] font-extrabold leading-tight tracking-[-0.02em] sm:text-xs">{verdict.label}</span>
                                        <span className={`mt-0.5 hidden text-[0.65rem] font-medium leading-tight md:block ${selected ? 'opacity-75' : 'text-muted-foreground'}`}>
                                            {verdict.description}
                                        </span>
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                </fieldset>

                <div className="p-2 sm:p-3 lg:p-4">
                    <div className="mb-3 hidden items-center gap-3 sm:flex">
                        <img
                            src={avatarSrc}
                            alt=""
                            className="h-9 w-9 rounded-full border border-border object-cover shadow-sm ring-2 ring-background"
                        />
                        <div className="min-w-0">
                            <p className="truncate text-xs font-extrabold text-foreground">Writing as {writerName}</p>
                            <p className="truncate text-[0.65rem] font-semibold text-muted-foreground">
                                {username ? `@${username.replace(/^@/, '')}` : 'Your review will appear on your profile'}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        role="switch"
                        aria-checked={isSpoiler}
                        disabled={disabled}
                        onClick={() => onSpoilerChange(!isSpoiler)}
                        className={`pressable flex min-h-11 w-full items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left disabled:cursor-not-allowed disabled:opacity-50 sm:px-3 ${isSpoiler
                            ? 'border-amber-400/45 bg-amber-500/[0.09]'
                            : 'border-border bg-surface/55 hover:bg-muted/60'
                            }`}
                    >
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${isSpoiler ? 'bg-amber-500 text-black shadow-sm' : 'bg-muted text-muted-foreground'}`}>
                            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-xs font-extrabold text-foreground sm:text-sm">Contains spoilers</span>
                            <span className="mt-0.5 hidden text-[0.65rem] font-medium leading-4 text-muted-foreground md:block">
                                Add a warning before readers see the full review.
                            </span>
                        </span>
                        <span className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${isSpoiler ? 'border-amber-400 bg-amber-400' : 'border-border bg-muted'}`} aria-hidden="true">
                            <span className={`absolute top-0.5 h-[1.125rem] w-[1.125rem] rounded-full bg-white shadow-sm transition-transform ${isSpoiler ? 'translate-x-[1.25rem]' : 'translate-x-0.5'}`} />
                        </span>
                    </button>

                    <div className="mt-2 rounded-lg border border-border bg-surface/70 p-2 shadow-inner transition-[border-color,box-shadow,background-color] focus-within:border-primary/50 focus-within:bg-surface-raised focus-within:ring-4 focus-within:ring-primary/10 sm:mt-3 sm:p-3">
                        <div className="mb-1 flex items-center justify-between gap-3">
                            <label htmlFor={`review-text-${mode}`} className="block text-xs font-extrabold text-foreground sm:text-sm">
                                Your review
                            </label>
                            <span className="shrink-0 text-[0.62rem] font-bold tabular-nums text-muted-foreground" aria-label={`${text.length} of 3000 characters used`}>
                                {text.length}/3000
                            </span>
                        </div>
                        <textarea
                            id={`review-text-${mode}`}
                            value={text}
                            onChange={(event) => onTextChange(event.target.value)}
                            placeholder="What worked, what did not, and what stayed with you?"
                            aria-label="Review text"
                            className={`${isPage ? 'lg:min-h-[13rem] lg:max-h-[24rem]' : 'md:min-h-[8rem] md:max-h-[16rem]'} min-h-16 max-h-32 w-full resize-none overflow-y-auto bg-transparent text-base leading-6 text-foreground outline-none placeholder:text-muted-foreground/60 md:resize-y`}
                            maxLength={3000}
                            autoFocus={autoFocus}
                            disabled={disabled}
                        />
                    </div>
                </div>
            </section>
        </div>
    );
}
