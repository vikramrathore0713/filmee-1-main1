import React, { useEffect, useId, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronDown, ChevronRight, DollarSign, Film, RefreshCw } from 'lucide-react';
import { advanceBookingSummary, boxOfficeTitle, BOX_OFFICE_LANGUAGES, type BoxOfficeMovie, crore, isUpcomingBoxOfficeMovie, showsAdvanceSummary, total } from '../services/boxOfficeService';
import { boxOfficePath, boxOfficeSourceId } from '../utils/boxOfficeIds.js';
import { navigateBackOrHome } from '../utils/navigation';
import { useBoxOffice } from '../hooks/useBoxOffice';
import {AdvanceBookingReport,advanceGross} from '../components/AdvanceBookingReport';

const dateLabel = (value: string | null | undefined, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
    value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, options) : 'Date unavailable';
const timestamp = (value: string | null | undefined) => value ? new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : null;
const count = (value: number | null | undefined) => value == null ? null : new Intl.NumberFormat('en-IN').format(value);
const bookingGross = (value: number | undefined) => value === undefined ? 'Unavailable' : `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 4 }).format(value)} cr`;

function Poster({ movie }: { movie: BoxOfficeMovie }) {
    const [failed, setFailed] = useState(false);
    return <div className="h-28 w-[74px] shrink-0 overflow-hidden rounded-xl border border-border bg-muted sm:h-32 sm:w-[85px]">
        {movie.source.posterPath && !failed
            ? <img className="h-full w-full object-cover" src={`https://image.tmdb.org/t/p/w342${movie.source.posterPath}`} alt={`${boxOfficeTitle(movie)} poster`} onError={() => setFailed(true)} />
            : <span className="grid h-full place-items-center"><Film aria-label="Poster unavailable" className="h-7 w-7 text-muted-foreground" /></span>}
    </div>;
}

function MovieHeader({ movie }: { movie: BoxOfficeMovie }) {
    const body = <><Poster movie={movie} /><div className="min-w-0 flex-1">
        <h2 className="text-[clamp(1.25rem,5.5vw,1.5rem)] font-bold leading-[1.15] tracking-tight">{boxOfficeTitle(movie)}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{movie.source.releaseDate ? dateLabel(movie.source.releaseDate, { day: 'numeric', month: 'long', year: 'numeric' }) : movie.source.releaseYear}</p>
        {movie.source.filmeeMovieId && <span className="mt-2 inline-flex items-center text-sm font-semibold text-primary">Movie details</span>}
    </div>{movie.source.filmeeMovieId && <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-active:translate-x-0.5" />}</>;
    const classes = 'group -mx-2 flex min-h-28 items-center gap-3 rounded-2xl px-2 py-2 text-left outline-none transition-colors hover:bg-muted/55 active:bg-muted focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none sm:gap-4';
    return movie.source.filmeeMovieId
        ? <Link data-poster-pressable to={`/movie/${movie.source.filmeeMovieId}`} aria-label={`Open movie details for ${boxOfficeTitle(movie)}`} className={classes}>{body}</Link>
        : <div className={classes}>{body}</div>;
}

function CollectionSummary({ movie }: { movie: BoxOfficeMovie }) {
    if (showsAdvanceSummary(movie)) {
        const booking = advanceBookingSummary(movie);
        return <section aria-label="Advance booking summary" className="mt-4 rounded-2xl border border-primary/20 bg-card px-4 py-4 sm:px-5">
            <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Advance booking gross</p>
            <p className="mt-1 break-words text-[clamp(1.9rem,9vw,2.35rem)] font-bold tracking-tight tabular-nums">{bookingGross(booking.amount)}</p>
            <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-4">{[['Tickets sold', count(booking.tickets)], ['Shows', count(booking.shows)], ['Show dates', booking.dates ? count(booking.dates) : null]].map(([label, value]) => <div className="min-w-0" key={label}>
                <dt className="text-[10px] leading-tight text-muted-foreground sm:text-xs">{label}</dt>
                <dd className="mt-1 break-words text-[clamp(.82rem,4.1vw,1.15rem)] font-semibold leading-tight tabular-nums">{value ?? 'Unavailable'}</dd>
            </div>)}</dl>
            <p className="mt-3 text-[11px] text-muted-foreground">India · Advance sales · INR</p>
        </section>;
    }
    const metrics = [['India net', 'india_net'], ['India gross', 'india_gross'], ['Overseas', 'overseas_gross']] as const;
    return <section aria-label="Collection summary" className="mt-4 rounded-2xl border border-primary/20 bg-card px-4 py-4 sm:px-5">
        <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Worldwide gross</p>
        <p className="mt-1 break-words text-[clamp(1.9rem,9vw,2.35rem)] font-bold tracking-tight tabular-nums">{crore(total(movie, 'worldwide_gross'))}</p>
        <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-4">{metrics.map(([label, metric]) => <div className="min-w-0" key={metric}>
            <dt className="text-[10px] leading-tight text-muted-foreground sm:text-xs">{label}</dt>
            <dd className="mt-1 break-words text-[clamp(.82rem,4.1vw,1.15rem)] font-semibold leading-tight tabular-nums">{crore(total(movie, metric))}</dd>
        </div>)}</dl>
        <p className="mt-3 text-[11px] text-muted-foreground">Cumulative · INR</p>
    </section>;
}

function DailyCollections({ movie }: { movie: BoxOfficeMovie }) {
    const rows = useMemo(() => movie.records.filter(record => record.scope === 'daily' && record.metric === 'india_net').sort((a, b) => (a.releaseDay || 0) - (b.releaseDay || 0)), [movie.records]);
    const languages = useMemo(() => [...new Set(rows.map(record => record.language))], [rows]);
    const [language, setLanguage] = useState(languages[0] || '');
    const visible = useMemo(() => rows.filter(record => record.language === language), [rows, language]);
    const [expanded, setExpanded] = useState(false);
    const breakdownId = useId();
    if (!rows.length) return null;
    const change = (index: number) => {
        const current = visible[index]?.amount;
        const previous = visible[index - 1]?.amount;
        return index === 0 || previous == null || previous === 0 || current == null ? null : (current - previous) / previous * 100;
    };
    const renderRow = (record: typeof visible[number]) => {
        const delta = change(visible.indexOf(record));
        return <div role="row" key={record.id} className="grid min-h-[3.65rem] grid-cols-[3.25rem_1fr_auto] items-center gap-2 border-b border-border/70 text-sm last:border-0">
            <span role="cell" className="font-semibold">D{record.releaseDay ?? '—'}</span>
            <span role="cell" className="text-muted-foreground">{dateLabel(record.collectionDate)}</span>
            <span role="cell" className="text-right"><span className="block font-semibold tabular-nums">{crore(record.amount)}</span><span className={`mt-0.5 block text-[11px] font-semibold tabular-nums ${delta == null ? 'text-muted-foreground' : delta >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{delta == null ? 'First day' : `${delta >= 0 ? '↑' : '↓'} ${Math.abs(delta).toFixed(1)}% vs previous day`}</span></span>
        </div>;
    };

    return <section className="mt-4 rounded-2xl border border-border bg-card px-4 py-4 sm:px-5" aria-labelledby="daily-heading">
        <div className="flex items-start justify-between gap-3"><div><h2 id="daily-heading" className="text-lg font-bold">Daily collections</h2><p className="mt-0.5 text-xs capitalize text-muted-foreground">{language} · India net</p></div>
            {languages.length > 1 && <label className="sr-only">Daily collection language<select value={language} onChange={event => setLanguage(event.target.value)}>{languages.map(item => <option key={item}>{item}</option>)}</select></label>}
        </div>
        <div role="table" aria-label={`${language} day-wise India net collections`} className="mt-4">
            <div role="row" className="grid grid-cols-[3.25rem_1fr_auto] gap-2 border-b border-border pb-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"><span role="columnheader">Day</span><span role="columnheader">Date</span><span role="columnheader" className="text-right">India net</span></div>
            <div>{visible.slice(0, 3).map(renderRow)}</div>
            <div id={breakdownId} aria-hidden={!expanded} inert={!expanded || undefined} className={`grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none ${expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}><div role="rowgroup" className="overflow-hidden">{visible.slice(3).map(renderRow)}</div></div>
        </div>
        {visible.length > 3 && <button type="button" aria-expanded={expanded} aria-controls={breakdownId} onClick={() => setExpanded(value => !value)} className="pressable mt-2 flex min-h-11 w-full items-center justify-center gap-1 rounded-lg text-sm font-semibold text-primary outline-none transition-colors hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none">{expanded ? 'Show first 3 days' : `View all days (${visible.length})`}<ChevronDown aria-hidden="true" size={17} className={`transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} /></button>}
    </section>;
}

function AdvanceBookings({ movie }: { movie: BoxOfficeMovie }) {
    const rows = useMemo(() => movie.records.filter(record => record.metric === 'advance_booking_gross'), [movie.records]);
    const ordered = useMemo(() => { const today = new Date().toISOString().slice(0, 10); const relevant = rows.filter(row => row.collectionDate && row.collectionDate >= today).sort((a, b) => (a.collectionDate || '').localeCompare(b.collectionDate || '')); const historical = rows.filter(row => !row.collectionDate || row.collectionDate < today).sort((a, b) => (b.collectionDate || '').localeCompare(a.collectionDate || '')); return [...relevant, ...historical]; }, [rows]);
    const [expanded, setExpanded] = useState(false); const [showAll, setShowAll] = useState(false); const breakdownId = useId();
    if (!rows.length) return null;
    const preview = ordered[0]; const languages = [...new Set(rows.map(row => row.language === 'all' ? 'All languages' : row.language))].join(', '); const shown = showAll ? ordered : ordered.slice(0, 4);
    return <section className="mt-4 rounded-2xl border border-border bg-card px-4 py-4 sm:px-5" aria-labelledby="booking-heading"><h2 id="booking-heading" className="text-lg font-bold">Advance bookings</h2><p className="mt-0.5 text-xs capitalize text-muted-foreground">{languages} · By show date</p>
        <div className="mt-4 rounded-xl bg-muted/55 px-3 py-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{dateLabel(preview.collectionDate, { weekday: 'short', day: 'numeric', month: 'short' })}</p>{preview.sourceStatus && <span className="text-[10px] text-muted-foreground">{preview.sourceStatus}</span>}</div><dl className="mt-3 grid grid-cols-3 gap-2"><div><dt className="text-[10px] text-muted-foreground">Advance gross</dt><dd className="mt-1 break-words text-sm font-semibold tabular-nums">{bookingGross(preview.amount)}</dd></div>{preview.tickets != null && <div><dt className="text-[10px] text-muted-foreground">Tickets sold</dt><dd className="mt-1 text-sm font-semibold tabular-nums">{count(preview.tickets)}</dd></div>}{preview.occupancyPercent != null && <div><dt className="text-[10px] text-muted-foreground">Occupancy</dt><dd className="mt-1 text-sm font-semibold tabular-nums">{preview.occupancyPercent}%</dd></div>}</dl></div>
        <button type="button" aria-expanded={expanded} aria-controls={breakdownId} onClick={() => setExpanded(value => !value)} className="pressable mt-2 flex min-h-11 w-full items-center justify-between gap-3 border-t border-border py-2 text-left text-sm font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-primary"><span>Booking breakdown</span><span className="flex items-center gap-1 text-xs text-muted-foreground">{rows.length} {rows.length === 1 ? 'date' : 'dates'}<ChevronDown aria-hidden="true" size={17} className={`text-primary transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} /></span></button>
        <div id={breakdownId} aria-hidden={!expanded} inert={!expanded || undefined} className={`grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none ${expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}><div className="overflow-hidden"><ul className="divide-y divide-border/70">{shown.map(record => <li key={record.id} className="py-3"><div className="flex items-start justify-between gap-3"><div><h3 className="text-xs font-bold uppercase tracking-wide">{dateLabel(record.collectionDate, { weekday: 'long', day: 'numeric', month: 'short' })}</h3><p className="mt-0.5 text-[10px] capitalize text-muted-foreground">{record.language}{record.periodLabel ? ` · ${record.periodLabel}` : ''}</p></div>{record.sourceStatus && <span className="text-right text-[10px] text-muted-foreground">{record.sourceStatus}</span>}</div><dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs"><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Advance gross</dt><dd className="font-semibold tabular-nums">{bookingGross(record.amount)}</dd></div>{record.tickets != null && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Tickets</dt><dd className="font-semibold tabular-nums">{count(record.tickets)}</dd></div>}{record.occupancyPercent != null && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Occupancy</dt><dd className="font-semibold tabular-nums">{record.occupancyPercent}%</dd></div>}{record.shows != null && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Shows</dt><dd className="font-semibold tabular-nums">{count(record.shows)}</dd></div>}</dl></li>)}</ul>{ordered.length > 4 && <button type="button" onClick={() => setShowAll(value => !value)} className="min-h-11 w-full rounded-lg text-sm font-semibold text-primary outline-none hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-primary">{showAll ? 'Show fewer dates' : `Show all ${ordered.length} dates`}</button>}</div></div>
    </section>;
}

function Freshness({ movie }: { movie: BoxOfficeMovie }) {
    const sourceUpdate = timestamp(movie.source.sourceUpdatedAt); const filmeeUpdate = timestamp(movie.source.lastDetailSuccessfulFetch || movie.source.lastSuccessfulFetch || movie.lastCheckedAt);
    return <footer className="mt-4 space-y-1 px-1 text-[11px] leading-relaxed text-muted-foreground">{sourceUpdate && <p>Source updated {sourceUpdate}</p>}{filmeeUpdate && <p>Filmee refreshed {filmeeUpdate}{movie.refreshStatus === 'hourly' ? ' · Periodic refresh' : ''}</p>}{movie.stale && <p>Refresh delayed · Showing the last verified figures</p>}</footer>;
}

function BoxOfficeLoading({ detail }: { detail: boolean }) {
    return <div role="status" aria-label="Loading box office" aria-live="polite">
        <span className="sr-only">Loading collections…</span>
        <div aria-hidden="true">
            {Array.from({ length: detail ? 1 : 3 }, (_, index) => <div key={index} className="mb-4 rounded-2xl border border-border bg-card p-4">
                <div className="flex gap-4 motion-safe:animate-pulse">
                    <div className="h-28 w-[74px] shrink-0 rounded-xl bg-muted sm:h-32 sm:w-[85px]" />
                    <div className="min-w-0 flex-1 space-y-3 py-1">
                        <div className="h-5 w-4/5 rounded bg-muted" />
                        <div className="h-3 w-1/2 rounded bg-muted" />
                        <div className="pt-4"><div className="h-3 w-2/3 rounded bg-muted" /><div className="mt-2 h-7 w-3/4 rounded bg-muted" /></div>
                    </div>
                </div>
                <div className="mt-4 border-t border-border pt-3"><div className="h-5 w-1/2 rounded bg-muted motion-safe:animate-pulse" /></div>
            </div>)}
            {detail && <div className="rounded-2xl border border-border bg-card p-4"><div className="mb-5 h-5 w-1/2 rounded bg-muted" />{Array.from({ length: 3 }, (_, index) => <div key={index} className="mb-3 h-11 rounded bg-muted motion-safe:animate-pulse" />)}</div>}
        </div>
    </div>;
}

export default function BoxOffice() {
    const location = useLocation(); const sourceId = location.pathname.startsWith('/box-office/') ? boxOfficeSourceId(decodeURIComponent(location.pathname.split('/')[2])) : undefined; const navigate = useNavigate(); const params = new URLSearchParams(location.search); const requested = params.get('language') || 'Hindi'; const language = BOX_OFFICE_LANGUAGES.includes(requested as typeof BOX_OFFICE_LANGUAGES[number]) ? requested : 'Hindi';
    const [limit, setLimit] = useState(30); const [search, setSearch] = useState('');
    const { movies, error, retry } = useBoxOffice(language, sourceId);
    useEffect(() => { setLimit(30); }, [language, sourceId]);
    const filtered = movies?.filter(movie => [movie.source.verifiedTitle, boxOfficeTitle(movie)].some(title => title.toLocaleLowerCase().includes(search.toLocaleLowerCase()))); const movie = movies?.find(item => item.source.id === sourceId);
    return <main className="mx-auto min-h-dvh max-w-2xl px-4 pb-[max(8rem,var(--app-content-bottom))] pt-[calc(var(--safe-area-top)+1rem)] text-foreground sm:px-6">
        <header className="mb-3 flex items-center gap-2"><button className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full outline-none hover:bg-muted active:bg-muted focus-visible:ring-2 focus-visible:ring-primary" aria-label="Go back" onClick={() => navigateBackOrHome(navigate)}><ArrowLeft size={22} /></button><div className="min-w-0 flex-1"><h1 className="break-words text-2xl font-bold leading-tight">Indian Box Office</h1><p className="text-xs text-muted-foreground">2026 · {sourceId ? 'Film collections' : 'The year in cinema'}</p></div><DollarSign aria-hidden="true" className="ml-auto shrink-0 text-primary" /></header>
        {!sourceId && <section className="mb-4 space-y-3"><label className="flex items-center justify-between gap-4 text-sm font-semibold">Language<select aria-label="Box Office language" value={language} onChange={event => { setSearch(''); navigate(`/box-office?language=${encodeURIComponent(event.target.value)}`, { replace: true }); }} className="min-h-11 min-w-0 rounded-xl border border-border bg-card px-4 text-base text-foreground">{BOX_OFFICE_LANGUAGES.map(item => <option key={item} value={item}>{item}</option>)}</select></label><label className="block"><span className="sr-only">Search 2026 films</span><input type="search" placeholder="Search 2026 films" value={search} onChange={event => { setSearch(event.target.value); setLimit(30); }} className="w-full rounded-xl border border-border bg-card px-4 py-3 text-base" /></label></section>}
        {!movies && !error && <BoxOfficeLoading detail={Boolean(sourceId)} />}
        {((error && !movies?.length) || (movies && (!movies.length || (sourceId && !movie)))) && <section className="rounded-2xl border border-border bg-card p-5"><h2 className="font-bold">Collections unavailable</h2><p className="mt-2 text-sm text-muted-foreground">We could not load verified collections. Please try again.</p><button className="mt-4 flex min-h-11 items-center gap-2 rounded-xl bg-muted px-4 outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={retry}><RefreshCw size={16} />Retry</button></section>}
        {error && Boolean(movies?.length) && <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground"><span>Refresh delayed · Showing saved figures</span><button onClick={retry} className="min-h-11 rounded-xl px-3 font-semibold text-primary outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary">Try again</button></div>}
        {movies && !sourceId && <>{filtered?.slice(0, limit).map(item => <Link key={item.source.id} to={`${boxOfficePath(item.source.id)}?language=${encodeURIComponent(language)}`} className="mb-4 block rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-muted motion-reduce:transition-none"><div className="flex gap-4"><Poster movie={item} /><div className="min-w-0 flex-1"><h2 className="text-lg font-bold leading-snug">{boxOfficeTitle(item)}</h2><p className="mt-2 text-xs text-muted-foreground">{isUpcomingBoxOfficeMovie(item) && 'Upcoming · '}{item.source.releaseDate ? dateLabel(item.source.releaseDate, { day: 'numeric', month: 'long', year: 'numeric' }) : 'Release date unavailable'}</p><p className="mt-4 text-xs text-muted-foreground">{showsAdvanceSummary(item) ? `Advance booking gross · ${language}` : 'Worldwide gross'}</p><p className="mt-1 text-2xl font-bold tabular-nums">{showsAdvanceSummary(item) ? advanceGross(advanceBookingSummary(item, language).amount) : crore(total(item, 'worldwide_gross'))}</p></div></div><div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-sm"><span className="text-muted-foreground">{showsAdvanceSummary(item) ? 'Tickets sold' : 'India net'} <span className="ml-1 font-semibold text-foreground">{showsAdvanceSummary(item) ? count(advanceBookingSummary(item, language).tickets) ?? 'Unavailable' : crore(total(item, 'india_net'))}</span></span><ChevronRight size={18} className="text-primary" /></div></Link>)}{filtered && filtered.length > limit && <button className="mb-5 min-h-11 w-full rounded-xl border border-border bg-card py-3 text-sm font-semibold" onClick={() => setLimit(value => value + 30)}>Show more films ({filtered.length - limit} remaining)</button>}{filtered?.length === 0 && <p className="py-6 text-center text-muted-foreground">No matching films.</p>}{movies[0] && <Freshness movie={movies[0]} />}</>}
        {movie && <><MovieHeader movie={movie} />{(!showsAdvanceSummary(movie) || !movie.advanceReport?.dates) && <CollectionSummary movie={movie} />}{movie.detailUnavailable && <p className="mt-4 text-sm text-muted-foreground">Day-wise figures are unavailable.</p>}<DailyCollections key={movie.source.id} movie={movie} />{showsAdvanceSummary(movie) && movie.advanceReport?.dates ? <AdvanceBookingReport key={movie.source.id} movie={movie} initialLanguage={language} /> : <AdvanceBookings movie={movie} />}<Freshness movie={movie} /></>}
    </main>;
}
