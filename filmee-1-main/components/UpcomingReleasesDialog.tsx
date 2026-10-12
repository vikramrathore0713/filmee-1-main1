import { openTitle } from '../utils/titleNavigation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Film, Flame, ImageOff, RotateCw, Tv, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { getUpcomingReleases, RELEASE_CALENDAR_LANGUAGES, type ReleaseCalendarItem } from '../services/releaseCalendarService';
import { Modal, ModalContent } from './ui';
import { mockDb } from '../mockDb';
import { TitleLanguageMenu } from './TitleLanguageMenu';
import { normalizeTitleLanguage, titleLanguageOptions } from '../utils/titleLanguages';

interface UpcomingReleasesDialogProps {
    isOpen: boolean;
    onClose: () => void;
}

type ReleaseFilter = 'all' | 'movie' | 'tv';
const RELEASE_BATCH_SIZE = 80;
const supportedLanguages = new Set<string>(RELEASE_CALENDAR_LANGUAGES);

const FILTERS: Array<{ id: ReleaseFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'movie', label: 'Movies' },
    { id: 'tv', label: 'New series' },
];

const parseConfirmedDate = (date: string) => {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day));
};

const formatMonth = (date: string) =>
    new Intl.DateTimeFormat(undefined, {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(parseConfirmedDate(date));

const formatDay = (date: string) => {
    const parsed = parseConfirmedDate(date);
    return {
        weekday: new Intl.DateTimeFormat(undefined, {
            weekday: 'short',
            timeZone: 'UTC',
        }).format(parsed),
        day: new Intl.DateTimeFormat(undefined, {
            day: '2-digit',
            timeZone: 'UTC',
        }).format(parsed),
        accessible: new Intl.DateTimeFormat(undefined, {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
            timeZone: 'UTC',
        }).format(parsed),
    };
};

const scoreAsPercent = (rating?: number) => {
    if (!rating || !Number.isFinite(rating) || rating <= 0) return null;
    return Math.round(rating <= 10 ? rating * 10 : rating);
};

export function UpcomingReleasesDialog({ isOpen, onClose }: UpcomingReleasesDialogProps) {
    const navigate = useNavigate();
    const [releases, setReleases] = useState<ReleaseCalendarItem[]>([]);
    const [filter, setFilter] = useState<ReleaseFilter>('all');
    const [languages, setLanguages] = useState<Record<ReleaseFilter, string>>({ all: '', movie: '', tv: '' });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [period, setPeriod] = useState('upcoming');
    const [partialCoverage, setPartialCoverage] = useState(false);
    const [visibleCount, setVisibleCount] = useState(RELEASE_BATCH_SIZE);
    const currentYear = new Date().getFullYear();
    const activePeriod = useRef(period);
    const calendarCache = useRef(new Map<string, { items: ReleaseCalendarItem[]; savedAt: number }>());
    const countedMovies = useRef(new Set<string>());
    const scrollContainer = useRef<HTMLDivElement | null>(null);
    const [interestCounts, setInterestCounts] = useState<Record<string, number>>({});
    const pendingRelease = useRef<ReleaseCalendarItem | null>(null);
    const calendarScroll = useRef(0);

    useEffect(() => {
        if (!isOpen) return;

        const controller = new AbortController();
        const cached = calendarCache.current.get(period);
        const cacheAge = cached ? Date.now() - cached.savedAt : Infinity;
        setError(null);
        setPartialCoverage(false);
        setInterestCounts({});
        countedMovies.current.clear();
        if (activePeriod.current !== period || loadAttempt > 0) {
            setVisibleCount(RELEASE_BATCH_SIZE);
            calendarScroll.current = 0;
            scrollContainer.current?.scrollTo?.({ top: 0 });
        }
        activePeriod.current = period;
        if (cached && cacheAge >= 0 && cacheAge < 5 * 60_000 && loadAttempt === 0) {
            setReleases(cached.items);
            setLoading(false);
            return () => controller.abort();
        }
        setLoading(true);
        setReleases([]);
        let partial = false;
        getUpcomingReleases({
            signal: controller.signal,
            ...(period === 'upcoming' ? {} : { year: Number(period) }),
            onPartialCoverage: () => { partial = true; },
        })
            .then((items) => {
                if (controller.signal.aborted) return;
                const supportedItems = items.filter(item => supportedLanguages.has(normalizeTitleLanguage(item.originalLanguage) || ''));
                setReleases(supportedItems);
                setPartialCoverage(partial);
                if (!partial) calendarCache.current.set(period, { items: supportedItems, savedAt: Date.now() });
            })
            .catch((loadError: unknown) => {
                if (controller.signal.aborted) return;
                console.error('Failed to load the release calendar', loadError);
                setError('The release calendar could not be loaded.');
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });

        return () => controller.abort();
    }, [isOpen, loadAttempt, period]);

    const languageOptions = useMemo(() => ({
        all: titleLanguageOptions(releases),
        movie: titleLanguageOptions(releases.filter(release => release.mediaType === 'movie')),
        tv: titleLanguageOptions(releases.filter(release => release.mediaType === 'tv')),
    }), [releases]);

    useEffect(() => {
        if (loading || error) return;
        setLanguages(previous => {
            const invalid = FILTERS.filter(option => previous[option.id] &&
                !languageOptions[option.id].some(language => language.code === previous[option.id]));
            if (invalid.length === 0) return previous;
            const next = { ...previous };
            invalid.forEach(option => { next[option.id] = ''; });
            return next;
        });
    }, [languageOptions, loading, error]);

    const selectedLanguage = languageOptions[filter].some(option => option.code === languages[filter])
        ? languages[filter] : '';
    const filteredReleases = useMemo(() => {
        const matching = filter === 'all'
            ? releases
            : releases.filter((release) => release.mediaType === filter);

        return matching.filter(release => !selectedLanguage || normalizeTitleLanguage(release.originalLanguage) === selectedLanguage).sort((a, b) =>
            a.releaseDate.localeCompare(b.releaseDate) || a.title.localeCompare(b.title)
        );
    }, [filter, releases, selectedLanguage]);

    const previousFilter = useRef(`${filter}:${selectedLanguage}`);
    useEffect(() => {
        if (loading) return;
        const key = `${filter}:${selectedLanguage}`;
        if (previousFilter.current === key) return;
        previousFilter.current = key;
        setVisibleCount(RELEASE_BATCH_SIZE);
        calendarScroll.current = 0;
        scrollContainer.current?.scrollTo?.({ top: 0 });
    }, [filter, selectedLanguage, loading]);

    const visibleReleases = useMemo(() => filteredReleases.slice(0, visibleCount), [filteredReleases, visibleCount]);
    useEffect(() => {
        if (!isOpen || loading) return;
        const movieIds = visibleReleases.filter(release => release.mediaType === 'movie' &&
            !countedMovies.current.has(release.id)).map(release => release.id);
        let active = true;
        if (movieIds.length > 0) void mockDb.getMovieInterestCounts(movieIds)
            .then(counts => {
                if (!active) return;
                movieIds.forEach(id => countedMovies.current.add(id));
                setInterestCounts(previous => ({ ...previous, ...counts }));
            })
            .catch(() => {});
        return () => { active = false; };
    }, [isOpen, loading, visibleReleases]);

    const monthGroups = useMemo(() => {
        const groups = new Map<string, ReleaseCalendarItem[]>();

        visibleReleases.forEach((release) => {
            const key = release.releaseDate.slice(0, 7);
            const month = groups.get(key) ?? [];
            month.push(release);
            groups.set(key, month);
        });

        return Array.from(groups.entries());
    }, [visibleReleases]);

    const openRelease = (release: ReleaseCalendarItem) => {
        pendingRelease.current = release;
        onClose();
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            onAfterClose={() => {
                const release = pendingRelease.current;
                pendingRelease.current = null;
                if (release) openTitle(navigate, {id: release.id, title: release.title, poster: release.poster || '', backdrop: release.backdrop, synopsis: release.overview, rating: release.rating, release_date: release.releaseDate, media_type: release.mediaType});
            }}
            ariaLabel="Release calendar"
            fullScreen
            backdropClassName="bg-black/75"
        >
            <ModalContent className="mx-auto h-[100dvh] max-h-none w-full max-w-none rounded-none border-0 bg-card p-0 text-card-foreground sm:my-auto sm:h-[min(92dvh,var(--visual-viewport-height))] sm:max-h-[min(92dvh,var(--visual-viewport-height))] sm:max-w-5xl sm:rounded-[18px] sm:border sm:border-border">
                <header className="relative z-30 shrink-0 border-b border-border/80 bg-card/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl sm:px-6 sm:pb-4 sm:pt-5">
                    <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                            <div className="flex items-center gap-2.5">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    <CalendarDays className="h-[18px] w-[18px]" aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                    <h2 className="truncate text-lg font-black tracking-tight sm:text-xl">Release calendar</h2>
                                    <p className="truncate text-xs text-muted-foreground sm:text-sm">Movies &amp; new series · dates may change</p>
                                </div>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close release calendar"
                            className="icon-button pressable shrink-0 border-border bg-background/80 text-foreground hover:bg-muted"
                        >
                            <X className="h-5 w-5" aria-hidden="true" />
                        </button>
                    </div>

                    <label className="mt-3 flex items-center gap-3 text-xs font-semibold text-muted-foreground sm:text-sm">
                        Calendar period
                        <select
                            aria-label="Calendar period"
                            value={period}
                            onChange={event => { setLoadAttempt(0); setPeriod(event.target.value); }}
                            className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm font-bold text-foreground sm:max-w-52"
                        >
                            <option value="upcoming">Next 6 months</option>
                            <option value={currentYear + 1}>{currentYear + 1} calendar</option>
                        </select>
                    </label>

                    <div className="mt-3 flex gap-1 rounded-xl bg-muted/70 p-1" aria-label="Filter releases">
                        {FILTERS.map((option) => (
                            <div
                                key={option.id}
                                className={`flex min-w-0 flex-1 items-center justify-center gap-0.5 rounded-lg px-1 transition-colors sm:px-2 ${
                                    filter === option.id
                                        ? 'bg-background text-foreground shadow-sm'
                                        : 'text-muted-foreground hover:text-foreground'
                                }`}
                            >
                                <button
                                    type="button"
                                    aria-pressed={filter === option.id}
                                    onClick={() => setFilter(option.id)}
                                    className="min-h-11 min-w-0 whitespace-nowrap rounded-md text-[13px] font-bold sm:px-1 sm:text-sm"
                                >
                                    {option.label}
                                </button>
                                <TitleLanguageMenu
                                    label={option.id === 'all' ? 'All releases' : option.label}
                                    options={languageOptions[option.id]}
                                    value={languages[option.id]}
                                    loading={loading}
                                    compact
                                    onOpen={() => setFilter(option.id)}
                                    onChange={language => setLanguages(previous => ({ ...previous, [option.id]: language }))}
                                />
                            </div>
                        ))}
                    </div>
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-modal-scroll
                    ref={node => { scrollContainer.current = node; if (node) node.scrollTop = calendarScroll.current; }}
                    onScroll={event => { if (!loading) calendarScroll.current = event.currentTarget.scrollTop; }}>
                    {partialCoverage && !loading && releases.length > 0 && <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 text-sm text-muted-foreground sm:px-6">
                        <span>Some releases could not be loaded.</span>
                        <button type="button" onClick={() => setLoadAttempt(attempt => attempt + 1)} className="min-h-11 rounded-lg px-3 font-bold text-primary">Try again</button>
                    </div>}
                    {loading ? (
                        <ReleaseCalendarSkeleton />
                    ) : error || (partialCoverage && releases.length === 0) ? (
                        <div className="flex min-h-[55vh] flex-col items-center justify-center px-6 text-center">
                            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
                                <CalendarDays className="h-6 w-6" aria-hidden="true" />
                            </span>
                            <h3 className="text-base font-extrabold">Calendar unavailable</h3>
                            <p className="mt-1 max-w-sm text-sm text-muted-foreground">{error || 'The release calendar could not be fully loaded.'}</p>
                            <button
                                type="button"
                                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
                                className="pressable mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground"
                            >
                                <RotateCw className="h-4 w-4" aria-hidden="true" />
                                Try again
                            </button>
                        </div>
                    ) : monthGroups.length === 0 ? (
                        <div className="flex min-h-[55vh] flex-col items-center justify-center px-6 text-center">
                            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                                {filter === 'tv' ? <Tv className="h-6 w-6" aria-hidden="true" /> : <Film className="h-6 w-6" aria-hidden="true" />}
                            </span>
                            <h3 className="text-base font-extrabold">No scheduled releases</h3>
                            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                                There are no {filter === 'movie' ? 'movies' : filter === 'tv' ? 'new series' : 'titles'} with scheduled dates in this window.
                            </p>
                        </div>
                    ) : (
                        <div className="pb-[max(2rem,env(safe-area-inset-bottom))]">
                            {monthGroups.map(([monthKey, items]) => (
                                <section key={monthKey} aria-labelledby={`month-${monthKey}`}>
                                    <div className="sticky top-0 z-20 border-y border-border/70 bg-card/95 px-4 py-2.5 backdrop-blur-xl sm:px-6">
                                        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
                                            <h3 id={`month-${monthKey}`} className="text-sm font-black tracking-tight">
                                                {formatMonth(items[0].releaseDate)}
                                            </h3>
                                            <span className="text-xs font-semibold text-muted-foreground">
                                                {items.length} {items.length === 1 ? 'release' : 'releases'}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-2 px-3 py-3 sm:px-6 md:grid-cols-2 md:gap-3 md:py-4">
                                        {items.map((release) => (
                                            <ReleaseRow
                                                key={`${release.mediaType}-${release.id}-${release.releaseDate}`}
                                                release={release}
                                                interestCount={release.mediaType === 'movie' ? interestCounts[release.id] || 0 : 0}
                                                onOpen={openRelease}
                                            />
                                        ))}
                                    </div>
                                </section>
                            ))}
                            {visibleReleases.length < filteredReleases.length && <div className="flex flex-col items-center gap-2 px-4 py-5">
                                <p className="text-xs text-muted-foreground">Showing {visibleReleases.length} of {filteredReleases.length} releases</p>
                                <button type="button" onClick={() => setVisibleCount(count => count + RELEASE_BATCH_SIZE)} className="pressable min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground">Show more releases</button>
                            </div>}
                        </div>
                    )}
                </div>
            </ModalContent>
        </Modal>
    );
}

function ReleaseRow({ release, interestCount, onOpen }: {
    release: ReleaseCalendarItem;
    interestCount: number;
    onOpen: (release: ReleaseCalendarItem) => void;
}) {
    const date = formatDay(release.releaseDate);
    const score = scoreAsPercent(release.rating);

    return (
        <button
            type="button"
            data-poster-pressable
            onClick={() => onOpen(release)}
            aria-label={`Open ${release.title}, releasing ${date.accessible}`}
            className="group flex min-h-[104px] w-full items-stretch gap-3 rounded-2xl border border-transparent bg-muted/35 p-2 text-left transition-colors hover:border-border hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
            <time
                dateTime={release.releaseDate}
                aria-label={date.accessible}
                className="flex w-12 shrink-0 flex-col items-center justify-center rounded-xl border border-border/70 bg-background/75 text-center"
            >
                <span className="text-[10px] font-black uppercase tracking-[0.12em] text-muted-foreground">{date.weekday}</span>
                <span className="mt-0.5 text-xl font-black leading-none tabular-nums">{date.day}</span>
            </time>

            <div className="relative aspect-[2/3] w-[58px] shrink-0 overflow-hidden rounded-lg bg-muted shadow-sm">
                {release.poster ? (
                    <img
                        src={release.poster}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                ) : (
                    <span className="flex h-full w-full items-center justify-center text-muted-foreground">
                        <ImageOff className="h-5 w-5" aria-hidden="true" />
                    </span>
                )}
            </div>

            <div className="flex min-w-0 flex-1 flex-col justify-center py-1">
                <h4 className="line-clamp-2 text-sm font-extrabold leading-snug text-foreground sm:text-[15px]">{release.title}</h4>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                    <span className="inline-flex items-center gap-1 rounded-full bg-background/75 px-2 py-1 text-muted-foreground">
                        {release.mediaType === 'movie' ? (
                            <Film className="h-3 w-3" aria-hidden="true" />
                        ) : (
                            <Tv className="h-3 w-3" aria-hidden="true" />
                        )}
                        {release.mediaType === 'movie' ? 'Movie' : 'New series'}
                    </span>
                    {score !== null && (
                        <span className="tabular-nums text-primary" aria-label={`${score} percent score`}>
                            {score}%
                        </span>
                    )}
                    {interestCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-primary" aria-label={`${interestCount} interested`}>
                            <Flame className="h-3 w-3" aria-hidden="true" />
                            <span className="tabular-nums">{interestCount.toLocaleString()} Interested</span>
                        </span>
                    )}
                </div>
            </div>
        </button>
    );
}

function ReleaseCalendarSkeleton() {
    return (
        <div className="animate-pulse pb-10" aria-label="Loading release calendar" role="status">
            {[0, 1].map((month) => (
                <div key={month}>
                    <div className="border-y border-border/70 px-4 py-3 sm:px-6">
                        <div className="mx-auto h-4 max-w-4xl rounded bg-muted" />
                    </div>
                    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-2 px-3 py-3 sm:px-6 md:grid-cols-2 md:gap-3">
                        {[0, 1, 2, 3].map((row) => (
                            <div key={row} className="flex min-h-[104px] items-stretch gap-3 rounded-2xl bg-muted/35 p-2">
                                <div className="w-12 shrink-0 rounded-xl bg-muted" />
                                <div className="aspect-[2/3] w-[58px] shrink-0 rounded-lg bg-muted" />
                                <div className="flex flex-1 flex-col justify-center gap-3">
                                    <div className="h-4 w-4/5 rounded bg-muted" />
                                    <div className="h-5 w-20 rounded-full bg-muted" />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            ))}
            <span className="sr-only">Loading releases</span>
        </div>
    );
}
