import {OverseasAdvanceReport} from '../components/OverseasAdvanceReport';
import {RamayanaIndiaAdvance} from '../components/RamayanaIndiaAdvance';
import {advanceFreshnessMs,isRamayanaIndia,hasRamayanaIndiaAdvance,RAMAYANA_INR_ID,RAMAYANA_OVERSEAS_ID} from '../utils/ramayanaAdvance.js';
import {defaultOverseasRegion,overseasMoney} from '../utils/overseasAdvance.js';
import '../src/styles/predict.css';
import {boxOfficeCatalogView,collectionHeadline,awaitingCollections} from '../utils/boxOfficeCatalogView.js';
import {useCollectionsRefresh} from '../hooks/useCollectionsRefresh';
import React, { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronDown, ChevronRight, Film, RefreshCw, Search } from 'lucide-react';
import { advanceBookingSummary, boxOfficeTitle, boxOfficeFilterLabel, BOX_OFFICE_FILTERS, type BoxOfficeMovie, crore, isUpcomingBoxOfficeMovie, newerAdvanceHeadline, showsAdvanceSummary, total } from '../services/boxOfficeService';
import { boxOfficePath, boxOfficeSourceId } from '../utils/boxOfficeIds.js';
import { navigateBackOrHome } from '../utils/navigation';
import {useBoxOfficeArtwork} from '../hooks/useBoxOfficeArtwork';
import { useBoxOffice } from '../hooks/useBoxOffice';
import {AdvanceBookingReport,advanceGross} from '../components/AdvanceBookingReport';
import {BoxOfficeHero} from '../components/BoxOfficeHero';
import { boxOfficeTimestamp, collectionFetchedAt } from '../utils/boxOfficeFreshness';
import '../src/styles/box-office.css';

const dateLabel = (value: string | null | undefined, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
    value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, options) : 'Date unavailable';
const count = (value: number | null | undefined) => value == null ? null : new Intl.NumberFormat('en-IN').format(value);
const bookingGross = advanceGross;
const hasIndiaAdvance=(movie:BoxOfficeMovie)=>!!(movie.advanceReport || movie.advanceHeadline || movie.records.some(row=>row.metric==='advance_booking_gross'));

function Poster({ movie, language }: { movie: BoxOfficeMovie; language:string }) {
    const {posterPath,posterRef}=useBoxOfficeArtwork(movie,language);
    const [failed, setFailed] = useState(false);
    useEffect(()=>setFailed(false),[posterPath]);
    return <div ref={posterRef} className="bo-catalog-poster">
        {posterPath && !failed
            ? <img className="h-full w-full object-cover" src={`https://image.tmdb.org/t/p/w342${posterPath}`} alt={`${boxOfficeTitle(movie)} poster`} onError={() => setFailed(true)} />
            : <span className="grid h-full place-items-center"><Film aria-label="Poster unavailable" className="h-7 w-7 text-muted-foreground" /></span>}
    </div>;
}

function CatalogueCard({ movie, language }: { movie: BoxOfficeMovie; language: string }) {
    const advance = showsAdvanceSummary(movie);
    const pending=advance ? isRamayanaIndia(movie) && !hasRamayanaIndiaAdvance(movie) : awaitingCollections(movie);
    const overseas=advance && !hasIndiaAdvance(movie) ? defaultOverseasRegion(movie.overseasAdvance) : undefined;
    const headline=collectionHeadline(movie);
    const metricLabels={worldwide_gross:'Worldwide gross',india_net:'India net',india_gross:'India gross',overseas_gross:'Overseas gross'};
    const booking = advance ? advanceBookingSummary(movie, language.toLowerCase()) : null;
    const observed=boxOfficeTimestamp(overseas ? movie.overseasAdvance!.fetchedAt : advance ? newerAdvanceHeadline(movie)?.dataAsOf || movie.advanceReport?.dataAsOf || movie.advanceReport?.updatedAt || movie.source.sourceUpdatedAt : collectionFetchedAt(movie));
    const release = movie.source.releaseDate
        ? new Date(`${movie.source.releaseDate.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
        : 'Release date unavailable';
    return <Link to={`${boxOfficePath(movie.source.id)}?language=${encodeURIComponent(language)}`} className="bo-catalog-card" data-box-office-card data-advance={advance}>
        <div className="bo-catalog-card-main">
            <Poster movie={movie} language={language}/>
            <div className="bo-catalog-copy">
                <div className="bo-catalog-card-heading"><h2>{boxOfficeTitle(movie)}</h2><ChevronRight size={18} aria-hidden="true"/></div>
                <p className="bo-catalog-date">{release}{isUpcomingBoxOfficeMovie(movie) && ' · Upcoming'}</p>
                <div className="bo-catalog-figures">
                    {(overseas || isRamayanaIndia(movie)) && <span className={`bo-market-tag${overseas?' is-overseas':''}`}>{overseas?'Overseas · $':advance?'India advance · INR':'India · INR'}</span>}
                    <p className="bo-catalog-metric">{overseas?`${overseas.label} advance`:advance ? `Advance booking · ${['All','Advance'].includes(language)?'All languages':language}` : metricLabels[headline?.metric as keyof typeof metricLabels] || 'Collections'}</p>
                    <p className="bo-catalog-gross">{pending?(advance?'Coming soon':'Collections coming soon'):overseas?overseasMoney(overseas.estimatedGross,overseas.currency):advance ? advanceGross(booking?.amount) : crore(headline ? total(movie,headline.metric) : undefined)}</p>
                    {overseas&&<p className="bo-catalog-net">Estimated ticket value · {count(overseas.tickets)} tickets</p>}
                    {!overseas && !advance && <p className="bo-catalog-net">India net <span>{crore(total(movie, 'india_net'))}</span></p>}
                </div>
            </div>
        </div>
        {advance && !overseas && !pending && <div className="bo-catalog-tickets"><span>Tickets sold</span><span>{count(booking?.tickets) ?? 'Unavailable'}</span></div>}
        {observed && <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{movie.stale ? 'Saved figures · ' : ''}{overseas?'Filmee checked':advance ? 'Source updated' : 'Filmee fetched'} {observed}</p>}
    </Link>;
}

function CollectionSummary({ movie,language='all' }: { movie: BoxOfficeMovie;language?:string }) {
    const advance = showsAdvanceSummary(movie);
    const headline=collectionHeadline(movie);
    const label={worldwide_gross:'Worldwide gross',india_net:'India net',india_gross:'India gross',overseas_gross:'Overseas gross'};
    const booking = advanceBookingSummary(movie,language);
    const scope=['all','advance'].includes(language.toLowerCase()) ? 'All languages' : language;
    return <BoxOfficeHero movie={movie} language={advance ? scope : undefined} artworkLanguage={language}
        status={advance ? 'Advance booking' : 'Box office collections'}
        label={advance ? 'Total advance gross' : label[headline?.metric as keyof typeof label] || 'Collections'}
        amount={advance ? advanceGross(booking.amount) : awaitingCollections(movie) ? 'Collections coming soon' : crore(headline ? total(movie,headline.metric) : undefined)}
        metrics={advance ? [
            { label: 'Tickets sold', value: count(booking.tickets) ?? 'Unavailable' },
            { label: 'Shows', value: count(booking.shows) ?? 'Unavailable' },
            { label: 'Show dates', value: booking.dates ? count(booking.dates)! : 'Unavailable' },
        ] : [
            { label: 'India net', value: crore(total(movie, 'india_net')) },
            { label: 'India gross', value: crore(total(movie, 'india_gross')) },
            { label: 'Overseas', value: crore(total(movie, 'overseas_gross')) },
        ]}
        scope={advance ? `${scope} · All dates on sale` : `Cumulative · All languages · INR${headline?.status==='live_estimate'?' · Live estimate':''}`}
        observedAt={advance ? movie.source.sourceUpdatedAt : collectionFetchedAt(movie)} delayed={movie.stale}/>
}

function DailyCollections({ movie }: { movie: BoxOfficeMovie }) {
    const dailyMetric=movie.records.some(record=>record.scope==='daily' && record.metric==='india_net')?'india_net':'india_gross';
    const metricLabel=dailyMetric==='india_net'?'India net':'India gross';
    const rows = useMemo(() => movie.records.filter(record => record.scope === 'daily' && record.metric === dailyMetric).sort((a, b) => (a.releaseDay || 0) - (b.releaseDay || 0)), [movie.records,dailyMetric]);
    const languages = useMemo(() => [...new Set(rows.map(record => record.language))].sort((a,b)=>a==='all'?-1:b==='all'?1:a.localeCompare(b)), [rows]);
    const [selectedLanguage, setLanguage] = useState('all');
    const language=languages.includes(selectedLanguage) ? selectedLanguage : languages[0] || '';
    const visible = useMemo(() => rows.filter(record => record.language === language), [rows, language]);
    const gross = useMemo(()=>new Map(movie.records.filter(record=>record.scope==='daily'&&record.metric==='india_gross'&&record.language===language).map(record=>[record.collectionDate,record.amount])),[movie.records,language]);
    const reportedTotal=Number(visible.reduce((sum,row)=>sum+row.amount,0).toFixed(8));
    const grossTotal=dailyMetric==='india_net'&&visible.length&&visible.every(row=>gross.has(row.collectionDate))?Number(visible.reduce((sum,row)=>sum+gross.get(row.collectionDate)!,0).toFixed(8)):null;
    const [expanded, setExpanded] = useState(false);
    const breakdownId = useId();
    useEffect(()=>{setLanguage('all');setExpanded(false);},[movie.source.id]);
    if (!rows.length && (showsAdvanceSummary(movie) || !movie.overseasAdvance && !movie.records.some(row=>row.metric==='advance_booking_gross'))) return null;
    const change = (index: number) => {
        const current = visible[index]?.amount;
        const previous = visible[index - 1]?.amount;
        return index === 0 || previous == null || previous === 0 || current == null ? null : (current - previous) / previous * 100;
    };
    const renderRow = (record: typeof visible[number]) => {
        const delta = change(visible.indexOf(record));
        return <div role="row" key={record.id} className="grid min-h-[3.65rem] grid-cols-[3.25rem_1fr_auto] items-center gap-2 border-b border-border/70 text-sm last:border-0">
            <span role="cell" className="font-semibold">{record.releaseDay===0?'Prev.':`D${record.releaseDay ?? '—'}`}</span>
            <span role="cell" className="text-muted-foreground">{dateLabel(record.collectionDate)}</span>
            <span role="cell" className="text-right"><span className="block font-semibold tabular-nums">{crore(record.amount)}</span>{dailyMetric==='india_net'&&gross.has(record.collectionDate)&&<span className="bo-row-sub block">Gross {crore(gross.get(record.collectionDate))}</span>}<span className={`mt-0.5 block text-[11px] font-semibold tabular-nums ${delta == null ? 'text-muted-foreground' : delta >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{delta == null ? visible.indexOf(record)===0 ? record.releaseDay===0?'Paid previews':record.releaseDay===1?'First day':'First reported day' : 'Change unavailable' : `${delta >= 0 ? '↑' : '↓'} ${Math.abs(delta).toFixed(1)}% vs previous${record.releaseDay===(visible[visible.indexOf(record)-1]?.releaseDay ?? 0)+1?'':' reported'} day`}</span></span>
        </div>;
    };

    return <section className="bo-card bo-section" aria-labelledby="daily-heading">
        <div className="bo-daily-heading"><div><h2 id="daily-heading" className="bo-section-title">Daily collections</h2><p className="bo-section-scope capitalize">{!rows.length ? 'Collections and bookings by show date' : `${language === 'all' ? 'All languages' : language} · ${metricLabel}`}</p></div>
            {languages.length > 1 && <label className="bo-select"><span className="sr-only">Daily collection language</span><select aria-label="Daily collection language" value={language} onChange={event => setLanguage(event.target.value)}>{languages.map(item => <option key={item} value={item}>{item === 'all' ? 'All languages' : item}</option>)}</select><ChevronDown size={16} aria-hidden="true"/></label>}
        </div>
        {visible.length>0&&<div className="mt-4 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border/70 bg-muted/30 p-3" aria-label="Reported daily collection total"><div><p className="bo-section-scope">{language==='all'?'All languages':language} · {visible.length} reported {visible.length===1?'day':'days'}</p><p className="mt-1 text-sm font-semibold">{metricLabel} {crore(reportedTotal)}</p>{grossTotal!==null&&<p className="bo-row-sub mt-1">India gross {crore(grossTotal)}</p>}</div><p className="bo-row-sub max-w-52">Total of the daily figures shown below.</p></div>}
        {rows.length>0&&!languages.includes('all')&&<p className="bo-empty mt-3">All-language daily totals are not available in this saved report. Refresh to check the latest figures.</p>}
        {visible.length > 0 && <div className="bo-latest-day" aria-label="Latest reported daily collection">
            <div className="bo-latest-heading"><span>Latest reported · {dateLabel(visible[visible.length - 1].collectionDate)}</span>{visible[visible.length - 1].status && <span className="bo-estimate">{{ live_estimate: 'Live estimate', early_estimate: 'Early estimate', final: 'Final' }[visible[visible.length - 1].status!]}</span>}</div>
            <strong>{crore(visible[visible.length - 1].amount)}</strong>
            <p className="bo-section-scope">Day {visible[visible.length - 1].releaseDay ?? '—'} · {metricLabel} · {language === 'all' ? 'All languages' : language}</p>
        </div>}
        {rows.length>0 && <div role="table" aria-label={`${language} day-wise ${metricLabel} collections`} className="mt-4">
            <div role="row" className="grid grid-cols-[3.25rem_1fr_auto] gap-2 border-b border-border pb-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"><span role="columnheader">Day</span><span role="columnheader">Date</span><span role="columnheader" className="text-right">{metricLabel}</span></div>
            <div>{visible.slice(0, 3).map(renderRow)}</div>
            <div id={breakdownId} aria-hidden={!expanded} inert={!expanded || undefined} className={`grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none ${expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}><div role="rowgroup" className="overflow-hidden">{visible.slice(3).map(renderRow)}</div></div>
        </div>
        }
        {visible.length > 3 && <button type="button" aria-expanded={expanded} aria-controls={breakdownId} onClick={() => setExpanded(value => !value)} className="pressable mt-2 flex min-h-11 w-full items-center justify-center gap-1 rounded-lg text-sm font-semibold text-primary outline-none transition-colors hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none">{expanded ? 'Show first 3 days' : `View all days (${visible.length})`}<ChevronDown aria-hidden="true" size={17} className={`transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} /></button>}
        {!showsAdvanceSummary(movie) && <AdvanceBookings movie={movie} embedded/>}
        {!showsAdvanceSummary(movie) && movie.overseasAdvance && <OverseasAdvanceReport movie={movie} embedded/>}
    </section>;
}

function AdvanceBookings({ movie, embedded=false }: { movie: BoxOfficeMovie; embedded?:boolean }) {
    const rows = useMemo(() => movie.records.filter(record => record.metric === 'advance_booking_gross'), [movie.records]);
    const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const ordered = useMemo(() => { const relevant = rows.filter(row => row.collectionDate && row.collectionDate >= today).sort((a, b) => (a.collectionDate || '').localeCompare(b.collectionDate || '')); const historical = rows.filter(row => !row.collectionDate || row.collectionDate < today).sort((a, b) => (b.collectionDate || '').localeCompare(a.collectionDate || '')); return [...relevant, ...historical]; }, [rows,today]);
    const [expanded, setExpanded] = useState(false); const [showAll, setShowAll] = useState(false); const breakdownId = useId();
    if (!rows.length) return null;
    const preview = ordered[0]; const languages = [...new Set(rows.map(row => row.language === 'all' ? 'All languages' : row.language))].join(', '); const shown = showAll ? ordered : ordered.slice(0, 4);
    const fetchedAt=rows.reduce((latest,row)=>Math.max(latest,Date.parse(row.importedAt)||0),0);
    const delayed=!fetchedAt || Date.now()-fetchedAt>=advanceFreshnessMs(movie);
    const Container=embedded ? 'div' : 'section';const Heading=embedded ? 'h3' : 'h2';
    return <Container className={embedded ? "mt-4 border-t border-border pt-4" : "bo-card bo-section"} role="region" aria-labelledby="booking-heading"><Heading id="booking-heading" className={embedded ? "text-base font-semibold" : "text-lg font-bold"}>{embedded ? 'Day-wise bookings' : 'Advance bookings'}</Heading><p className="mt-0.5 text-xs capitalize text-muted-foreground">{languages} · By show date</p>
        <p className="mt-2 text-[11px] text-muted-foreground">{movie.source.advanceUpdatedAt && <>Source updated {boxOfficeTimestamp(movie.source.advanceUpdatedAt)} · </>}Filmee checked {fetchedAt ? boxOfficeTimestamp(new Date(fetchedAt).toISOString()) : 'Unavailable'}</p>
        {delayed && <p role="status" className="mt-1 text-xs text-muted-foreground">Booking refresh delayed · Showing the last verified bookings</p>}
        <div className="mt-4 rounded-xl bg-muted/55 px-3 py-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{dateLabel(preview.collectionDate, { weekday: 'short', day: 'numeric', month: 'short' })}</p>{preview.sourceStatus && <span className="text-[10px] text-muted-foreground">{preview.sourceStatus}</span>}</div><dl className="mt-3 grid grid-cols-3 gap-2"><div><dt className="text-[10px] text-muted-foreground">Advance gross</dt><dd className="mt-1 break-words text-sm font-semibold tabular-nums">{bookingGross(preview.amount)}</dd></div>{preview.tickets != null && <div><dt className="text-[10px] text-muted-foreground">Tickets sold</dt><dd className="mt-1 text-sm font-semibold tabular-nums">{count(preview.tickets)}</dd></div>}{preview.occupancyPercent != null && <div><dt className="text-[10px] text-muted-foreground">Occupancy</dt><dd className="mt-1 text-sm font-semibold tabular-nums">{preview.occupancyPercent}%</dd></div>}</dl></div>
        <button type="button" aria-expanded={expanded} aria-controls={breakdownId} onClick={() => setExpanded(value => !value)} className="pressable mt-2 flex min-h-11 w-full items-center justify-between gap-3 border-t border-border py-2 text-left text-sm font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-primary"><span>Booking breakdown</span><span className="flex items-center gap-1 text-xs text-muted-foreground">{rows.length} {rows.length === 1 ? 'date' : 'dates'}<ChevronDown aria-hidden="true" size={17} className={`text-primary transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} /></span></button>
        <div id={breakdownId} aria-hidden={!expanded} inert={!expanded || undefined} className={`grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none ${expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}><div className="overflow-hidden"><ul className="divide-y divide-border/70">{shown.map(record => <li key={record.id} className="py-3"><div className="flex items-start justify-between gap-3"><div><h3 className="text-xs font-bold uppercase tracking-wide">{dateLabel(record.collectionDate, { weekday: 'long', day: 'numeric', month: 'short' })}</h3><p className="mt-0.5 text-[10px] capitalize text-muted-foreground">{record.language}{record.periodLabel ? ` · ${record.periodLabel}` : ''}</p></div>{record.sourceStatus && <span className="text-right text-[10px] text-muted-foreground">{record.sourceStatus}</span>}</div><dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs"><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Advance gross</dt><dd className="font-semibold tabular-nums">{bookingGross(record.amount)}</dd></div>{record.tickets != null && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Tickets</dt><dd className="font-semibold tabular-nums">{count(record.tickets)}</dd></div>}{record.occupancyPercent != null && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Occupancy</dt><dd className="font-semibold tabular-nums">{record.occupancyPercent}%</dd></div>}{record.shows != null && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Shows</dt><dd className="font-semibold tabular-nums">{count(record.shows)}</dd></div>}</dl></li>)}</ul>{ordered.length > 4 && <button type="button" onClick={() => setShowAll(value => !value)} className="min-h-11 w-full rounded-lg text-sm font-semibold text-primary outline-none hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-primary">{showAll ? 'Show fewer dates' : `Show all ${ordered.length} dates`}</button>}</div></div>
    </Container>;
}

function Freshness({ movie, detailed = false }: { movie: BoxOfficeMovie; detailed?: boolean }) {
    if(showsAdvanceSummary(movie) && isRamayanaIndia(movie) && !hasRamayanaIndiaAdvance(movie))return null;
    if(movie.overseasAdvance && showsAdvanceSummary(movie) && !hasIndiaAdvance(movie))return null;
    const advance = showsAdvanceSummary(movie);
    const sourceUpdate = boxOfficeTimestamp(movie.source.sourceUpdatedAt);
    const filmeeUpdate = boxOfficeTimestamp(advance ? movie.advanceHeadline?.importedAt || movie.source.lastDetailSuccessfulFetch || movie.source.lastSuccessfulFetch : collectionFetchedAt(movie));
    const sourceLabel = advance ? 'Source updated' : 'Source timestamp';
    const fetchedLabel = advance ? 'Filmee refreshed' : 'Filmee fetched';
    if (!detailed) return <footer className="mt-4 space-y-1 px-1 text-[11px] leading-relaxed text-muted-foreground">{sourceUpdate && <p>{sourceLabel} {sourceUpdate}</p>}{filmeeUpdate && <p>{fetchedLabel} {filmeeUpdate}{movie.refreshStatus === 'hourly' ? ' · Periodic refresh' : ''}</p>}{movie.stale && <p>Refresh delayed · Showing the last verified figures</p>}</footer>;
    return <footer className="mt-3 px-1 text-[11px] leading-relaxed text-muted-foreground">
        {movie.stale && <p>Refresh delayed · Showing the last verified figures</p>}
        <details className="bo-info"><summary>Data freshness<ChevronDown className="bo-chevron" size={15} aria-hidden="true"/></summary><div>
            {sourceUpdate && <p>{sourceLabel} {sourceUpdate}</p>}
            {filmeeUpdate && <p>{fetchedLabel} {filmeeUpdate}{movie.refreshStatus === 'hourly' ? ' · Periodic refresh' : ''}</p>}
            {!advance && <p>Fetched shows when Filmee retrieved the collection figures. It does not mean the source published new figures at that time.</p>}
            {movie.source.collectionSources?.length ? <p>Sources: {movie.source.collectionSources.map((source,index)=><React.Fragment key={source.url}>{index>0?' · ':''}<a href={source.url} target="_blank" rel="noopener noreferrer" className="underline">{source.name}</a>{source.role?` (${source.role.toLowerCase()})`:''}</React.Fragment>)}</p> : movie.source.collectionSourceUrl && <p>Source: <a href={movie.source.collectionSourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{movie.source.sourceName}</a></p>}
            {movie.source.selectionRule && <p>Source choice: {movie.source.selectionRule}.</p>}
            <p>Estimates may change as the source publishes updates. Cumulative collections and advance sales are separate figures.</p>
        </div></details>
    </footer>;
}

function BoxOfficeLoading({ detail }: { detail: boolean }) {
    if (!detail) return <div role="status" aria-label="Loading box office" aria-live="polite">
        <span className="sr-only">Loading collections…</span>
        <div aria-hidden="true" className="bo-catalog-list">{Array.from({ length: 3 }, (_, index) => <div key={index} className="bo-catalog-card bo-catalog-skeleton">
            <div className="bo-catalog-card-main motion-safe:animate-pulse"><div className="bo-catalog-poster bg-muted"/><div className="bo-catalog-copy">
                <div className="h-5 w-4/5 rounded bg-muted"/><div className="mt-3 h-3 w-2/3 rounded bg-muted"/>
                <div className="bo-catalog-figures"><div className="h-3 w-3/4 rounded bg-muted"/><div className="mt-2 h-7 w-4/5 rounded bg-muted"/>{index > 0 && <div className="mt-3 h-3 w-2/3 rounded bg-muted"/>}</div>
            </div></div>{index === 0 && <div className="bo-catalog-tickets"><div className="h-4 w-1/3 rounded bg-muted"/><div className="h-4 w-1/5 rounded bg-muted"/></div>}
        </div>)}</div>
    </div>;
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

const PredictExperience=lazy(()=>import('../components/predict/PredictExperience'));

export default function BoxOffice() {
    const location = useLocation(); const sourceId = location.pathname.startsWith('/box-office/') ? boxOfficeSourceId(decodeURIComponent(location.pathname.split('/')[2])) : undefined; const navigate = useNavigate(); const params = new URLSearchParams(location.search); const requested = params.get('language') || 'All'; const language = BOX_OFFICE_FILTERS.includes(requested as typeof BOX_OFFICE_FILTERS[number]) ? requested : 'All';
    const tab=!sourceId && params.get('tab')==='predictions'?'predictions':'collections';
    const seenCollections=useRef(tab==='collections'),seenPredictions=useRef(tab==='predictions');
    if(tab==='collections')seenCollections.current=true;
    if(tab==='predictions')seenPredictions.current=true;
    const selectTab=(next:string)=>{const query=new URLSearchParams(location.search);if(next==='predictions')query.set('tab',next);else query.delete('tab');navigate('/box-office'+(query.size?'?'+query:''));};
    const [limit, setLimit] = useState(30); const [search, setSearch] = useState('');
    const { movies, error, retry, refreshing } = useBoxOffice(language, sourceId, seenCollections.current);
    const manual = useCollectionsRefresh(language, sourceId);
    const refreshButton = <button type="button" className="bo-refresh-button" aria-label="Refresh box office collections" title={manual.disabled ? 'A source refresh is already running or available again shortly' : 'Fetch current figures from the source'} disabled={manual.disabled} aria-busy={manual.refreshing} onClick={() => void manual.refresh()}><RefreshCw size={20} aria-hidden="true" className={manual.refreshing ? 'animate-spin motion-reduce:animate-none' : ''}/></button>;
    useEffect(() => { setLimit(30); }, [language, sourceId]);
    const filtered = movies && boxOfficeCatalogView(movies,language).filter(movie => [movie.source.verifiedTitle, boxOfficeTitle(movie)].some(title => title.toLocaleLowerCase().includes(search.toLocaleLowerCase()))); const movie = movies?.find(item => item.source.id === sourceId || item.source.aliasIds?.includes(sourceId));
    return <main className={`${sourceId ? 'box-office-detail' : 'box-office-catalog'} mx-auto min-h-dvh max-w-2xl px-4 pb-[max(8rem,var(--app-content-bottom))] pt-[calc(var(--safe-area-top)+1rem)] text-foreground sm:px-6`}>
        {sourceId ? <header className="mb-3 flex items-center gap-2"><button className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full outline-none hover:bg-muted active:bg-muted focus-visible:ring-2 focus-visible:ring-primary" aria-label="Go back" onClick={() => navigateBackOrHome(navigate, sourceId===RAMAYANA_OVERSEAS_ID || sourceId===RAMAYANA_INR_ID && movie && showsAdvanceSummary(movie) ? '/box-office?language=Advance' : sourceId===RAMAYANA_INR_ID ? '/box-office' : '/home')}><ArrowLeft size={22} /></button><div className="min-w-0 flex-1"><h1 className="break-words text-2xl font-bold leading-tight">{sourceId===RAMAYANA_OVERSEAS_ID?'Overseas Advance':movie && isRamayanaIndia(movie) && showsAdvanceSummary(movie)?'Advance Bookings':'Indian Box Office'}</h1><p className="text-xs text-muted-foreground">{sourceId===RAMAYANA_OVERSEAS_ID?'Overseas markets':movie && isRamayanaIndia(movie) && showsAdvanceSummary(movie)?'India advance · INR':'2026 · Film collections'}</p></div>{refreshButton}</header> : <>
            <header className="bo-catalog-header"><div className="bo-catalog-heading"><h1>Indian Box Office</h1><button type="button" aria-label="Go back" onClick={() => navigateBackOrHome(navigate)}/></div><div className="bo-catalog-actions" hidden={tab!=='collections'}><span className="bo-catalog-year">2026</span>{refreshButton}</div></header>
            <div className="box-office-tabs" data-predict-active={tab==='predictions'} role="tablist" aria-label="Box office view">{['collections','predictions'].map((item,index)=><button key={item} type="button" id={`box-office-tab-${item}`} role="tab" aria-selected={tab===item} tabIndex={tab===item?0:-1} aria-controls={`box-office-panel-${item}`} onClick={()=>selectTab(item)} onKeyDown={event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?'collections':event.key==='End'?'predictions':index===0?'predictions':'collections';selectTab(next);document.getElementById(`box-office-tab-${next}`)?.focus();}}}>{item==='collections'?'Collections':'Predictions'}</button>)}</div>
            <section hidden={tab!=='collections'} className="bo-catalog-controls" aria-label="Find box office films">
                <label className="bo-catalog-search"><span className="sr-only">Search 2026 films</span><Search aria-hidden="true"/><input type="search" placeholder="Search films" value={search} onChange={event => { setSearch(event.target.value); setLimit(30); }}/></label>
                <label className="bo-catalog-language" style={{ '--bo-language-length': boxOfficeFilterLabel(language).length } as React.CSSProperties}><span className="sr-only">Box Office language</span><select value={language} onChange={event => { setSearch(''); navigate(`/box-office?language=${encodeURIComponent(event.target.value)}`, { replace: true }); }}>{BOX_OFFICE_FILTERS.map(item => <option key={item} value={item}>{boxOfficeFilterLabel(item)}</option>)}</select><ChevronDown aria-hidden="true"/></label>
            </section>
        </>}
        {!sourceId && seenPredictions.current && <div id="box-office-panel-predictions" role="tabpanel" aria-labelledby="box-office-tab-predictions" hidden={tab!=='predictions'}><Suspense fallback={<p role="status">Loading FILMEE PREDICT…</p>}><PredictExperience active={tab==='predictions'}/></Suspense></div>}
        <div id={!sourceId?'box-office-panel-collections':undefined} role={!sourceId?'tabpanel':undefined} aria-labelledby={!sourceId?'box-office-tab-collections':undefined} hidden={tab!=='collections'}>
        {manual.message && <p role="status" aria-live="polite" className="bo-refresh-message">{manual.message}</p>}
        {!movies && !error && <BoxOfficeLoading detail={Boolean(sourceId)} />}
        {Boolean(movies?.length) && <span role="status" className="sr-only">{refreshing ? 'Checking for updated figures' : ''}</span>}
        {((error && !movies?.length) || (movies && sourceId && !movie)) && <section className="rounded-2xl border border-border bg-card p-5"><h2 className="font-bold">Collections unavailable</h2><p className="mt-2 text-sm text-muted-foreground">We could not load verified collections. Please try again.</p><button className="mt-4 flex min-h-11 items-center gap-2 rounded-xl bg-muted px-4 outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={retry}><RefreshCw size={16} />Retry</button></section>}
        {movies && !sourceId && <><div className="bo-catalog-list">{filtered?.slice(0, limit).map(item => <CatalogueCard key={item.source.id} movie={item} language={language}/>)}</div>{filtered && filtered.length > limit && <button className="bo-catalog-more" onClick={() => setLimit(value => value + 30)}>Show more films ({filtered.length - limit} remaining)</button>}{filtered?.length === 0 && <p className="py-6 text-center text-muted-foreground">{language==='Advance' ? 'No unreleased films with active advance bookings.' : 'No films with published collections match your search.'}</p>}{filtered?.[0] && <Freshness movie={filtered[0]} />}</>}
        {movie && <>
            {isRamayanaIndia(movie) && showsAdvanceSummary(movie) ? <RamayanaIndiaAdvance movie={movie}>
                {movie.advanceReport?<AdvanceBookingReport key={`advance:${movie.source.id}`} movie={movie} initialLanguage={language==='Advance'?'All':language}/>:<><CollectionSummary movie={movie} language={language}/><AdvanceBookings movie={movie}/></>}
            </RamayanaIndiaAdvance> : showsAdvanceSummary(movie) && movie.overseasAdvance && !hasIndiaAdvance(movie) ? <OverseasAdvanceReport movie={movie}/> : showsAdvanceSummary(movie) && movie.advanceReport ? <>
                <AdvanceBookingReport key={`advance:${movie.source.id}`} movie={movie} initialLanguage={language==='Advance'?'All':language}/>
                <DailyCollections key={`daily:${movie.source.id}`} movie={movie}/>
            </> : <>
                <CollectionSummary movie={movie} language={language}/>
                <DailyCollections key={`daily:${movie.source.id}`} movie={movie}/>
                {showsAdvanceSummary(movie) && <AdvanceBookings movie={movie}/>}
            </>}
            {showsAdvanceSummary(movie) && movie.overseasAdvance && hasIndiaAdvance(movie) && <OverseasAdvanceReport movie={movie} embedded/>}
            {movie.detailUnavailable && <p className="mt-4 text-sm text-muted-foreground">Day-wise figures are unavailable.</p>}
            <Freshness movie={movie} detailed/>
            {error && <p role="status" className="mt-2 text-xs text-muted-foreground">Connection delayed · Updates will resume automatically.</p>}
        </>}
        {!sourceId && error && Boolean(movies?.length) && <p role="status" className="mt-2 text-xs text-muted-foreground">Connection delayed · Updates will resume automatically.</p>}
        </div>
    </main>;
}
