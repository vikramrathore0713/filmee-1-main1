import {kingPicFigures, picShare} from '../utils/kingPic';
import {boxOfficeTimestamp} from '../utils/boxOfficeFreshness';
import {boxOfficeToday} from '../utils/boxOfficeRelease.js';
import {isKingIndia,kingNextDay} from '../utils/kingAdvance.js';
import {advanceFreshnessMs} from '../utils/ramayanaAdvance.js';
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, SlidersHorizontal } from 'lucide-react';
import type { KingPicReport, AdvanceObservation, AdvanceReport, AdvanceRow, BoxOfficeMovie } from '../services/boxOfficeService';
import { advanceHeadlineForLanguage,newerAdvanceHeadline } from '../services/boxOfficeService';
import { BoxOfficeHero } from './BoxOfficeHero';
import { BoxOfficeFiltersSheet } from './BoxOfficeFiltersSheet';

const number = (value: number | null | undefined) => value == null ? 'Unavailable' : new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value);
const compactTickets = (value: number | null) => value == null ? 'Unavailable' : value >= 100_000 ? `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value / 100_000)}L` : number(value);
import {advanceGross} from '../utils/advanceGross';
export {advanceGross};
const observation = (value: AdvanceObservation, excluded: boolean) => excluded ? value.withoutBlocked : value.value;
const title = (language: string) => language === 'all' ? 'All languages' : language[0].toUpperCase() + language.slice(1);
const date = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const groupedCity = (row: AdvanceRow) => /^others?\b/i.test(row.label);
const validCoverage = (value: number | null | undefined) => value != null && Number.isSafeInteger(value) && value >= 0;

function Metrics({ items }: { items: [string, string][] }) {
    return <dl className="bo-row-metrics">{items.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

function Breakdown({ heading, scope, rows, excluded, kind, regions = [], hideMissing = false, openingDay = false }: {
    heading: string; scope: string; rows: AdvanceRow[]; hideMissing?: boolean; openingDay?: boolean; excluded: boolean; kind?: 'format' | 'band' | 'date' | 'city' | 'opening'; regions?: string[];
}) {
    const [expanded, setExpanded] = useState(false);
    const [search, setSearch] = useState('');
    const ordered = useMemo(() => kind === 'city' ? [...rows].sort((a, b) => Number(groupedCity(a)) - Number(groupedCity(b))
        || (observation(b.gross, excluded) ?? -1) - (observation(a.gross, excluded) ?? -1)) : rows, [rows, excluded, kind]);
    const filtered = useMemo(() => ordered.filter(row => row.label.toLowerCase().includes(search.toLowerCase())), [ordered, search]);
    const previewCount = kind === 'city' ? 4 : 5;
    const visible = expanded || search ? filtered : filtered.slice(0, previewCount);
    const namedCities = ordered.filter(row => !groupedCity(row));
    const cityName = (row: AdvanceRow) => {
        // Compact a source-provided city/state label using source-provided states.
        // The complete location is retained in the expanded row and its name.
        const region = [...regions].sort((a, b) => b.length - a.length).find(region => row.label.toLowerCase().endsWith(` ${region.toLowerCase()}`));
        return region ? row.label.slice(0, -region.length).trim() : row.label;
    };
    const content = !rows.length ? <p className="bo-empty">A {heading.toLowerCase()} breakdown has not been published for this selection.</p> : <>
            {kind === 'city' && expanded && <label><span className="sr-only">Search reported cities</span><input className="bo-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search reported cities"/></label>}
            <ul className="bo-rows">{visible.map(row => {
                const gross = observation(row.gross, excluded), tickets = observation(row.tickets, excluded), occupancy = observation(row.occupancy, excluded);
                const items: [string, string][] = [
                    [openingDay ? 'Tickets booked' : 'Tickets sold', number(tickets)], ['Shows', number(row.shows)],
                    ['Occupancy', occupancy == null ? 'Unavailable' : `${number(occupancy)}%`],
                ];
                if (row.soldOut != null) items.push(['Sold-out shows', number(row.soldOut)]);
                if (row.housefull != null) items.push(['Housefull shows', number(row.housefull)]);
                if (openingDay && row.averageTicketPrice != null) items.push(['Average ticket price', '₹'+number(row.averageTicketPrice)]);
                if (kind === 'format') items.push(['Average ticket price', row.averageTicketPrice == null ? 'Unavailable' : `₹${number(row.averageTicketPrice)}`]);
                if (row.sharePercent != null) items.push([kind === 'band' || !openingDay ? 'Share of shows' : 'Share of gross', `${number(row.sharePercent)}%`]);
                const rank = kind === 'city' && !groupedCity(row) ? namedCities.indexOf(row) + 1 : null;
                const supporting = hideMissing ? [
                    ...((kind === 'opening' && tickets != null) ? [number(tickets)+' tickets'] : []),
                    ...(row.shows != null ? [number(row.shows)+' shows'] : []),
                    ...(occupancy != null ? [number(occupancy)+'% occupancy'] : []),
                    ...(kind === 'band' && row.sharePercent != null ? [number(row.sharePercent)+'% of shows'] : []),
                ].join(' · ') : kind === 'format' || kind === 'opening' || kind === 'date'
                    ? `${number(tickets)} tickets · ${number(row.shows)} shows`
                    : kind === 'band' ? `${number(row.shows)} shows · ${row.sharePercent == null ? 'Share unavailable' : `${number(row.sharePercent)}% of shows`}`
                        : `${number(row.shows)} shows · ${occupancy == null ? 'Occupancy unavailable' : `${number(occupancy)}% occupancy`}`;
                return <li key={`${row.label}:${row.language || ''}`}>
                    <details className="bo-row">
                        <summary aria-label={`Details for ${row.label}`}>
                            <div className="bo-row-main">
                                {kind === 'city' && <span className="bo-rank" aria-label={rank ? `Rank ${rank}` : 'Grouped cities'}>{rank || '—'}</span>}
                                <div className="min-w-0"><h3 className="bo-row-name">{kind === 'city' ? cityName(row) : row.label}</h3><p className="bo-row-sub">{supporting}</p>
                                    {row.showDate && <p className="bo-row-sub">{date(row.showDate)}{row.status ? ` · ${row.status}` : ''}</p>}
                                </div>
                                {kind !== 'band' && (!hideMissing || gross != null) && <p className="bo-row-gross">{kind === 'city' && advanceGross(gross).includes(' lakh') ? <><span aria-hidden="true">{advanceGross(gross).replace(' lakh', 'L')}</span><span className="sr-only">{advanceGross(gross)}</span></> : advanceGross(gross)}</p>}
                                <ChevronRight className="bo-row-arrow" size={14} aria-hidden="true"/>
                            </div>
                            {kind === 'city' && occupancy != null && <progress className="bo-occupancy" max={100} value={Math.max(0, Math.min(100, occupancy))} aria-label={`${row.label} occupancy`}>{number(occupancy)}%</progress>}
                        </summary>
                        <Metrics items={kind === 'band' ? items.filter(([label]) => label === 'Shows' || label === 'Share of shows') : hideMissing ? items.filter(([,value])=>value !== 'Unavailable') : items}/>
                        {kind === 'city' && cityName(row) !== row.label && <p className="bo-row-sub pb-3">{row.label}</p>}
                        {row.status && !row.showDate && <p className="bo-row-sub pb-3">{row.status}</p>}
                    </details>
                </li>;
            })}</ul>
            {!filtered.length && <p className="bo-empty">No matching city in the published breakdown.</p>}
            {kind !== 'city' && filtered.length > previewCount && !search && <button type="button" onClick={() => setExpanded(value => !value)} aria-expanded={expanded} className="bo-view-all">{expanded ? 'Show fewer' : `Show all ${filtered.length} rows`}</button>}
        </>;
    return kind === 'city' ? <section className="bo-card bo-section" data-report-section="city" aria-label="Top cities">
        <header className="bo-city-heading"><h2 className="bo-section-title">{heading}</h2>{rows.length > 0 && <button type="button" aria-label={expanded ? 'Show top cities' : 'View all cities'} aria-expanded={expanded} onClick={() => { setExpanded(value => !value); setSearch(''); }}>{expanded ? 'Show top' : 'View all'}<ChevronRight size={16} aria-hidden="true"/></button>}</header>
        <p className="bo-section-scope">{scope}</p>{content}
    </section> : <details className="bo-card bo-section" data-report-section={kind || heading} open={kind === 'format' || kind === 'opening'}>
        <summary><span><span className="bo-section-title">{heading}</span><span className="block bo-section-scope">{scope}</span></span><ChevronDown className="bo-chevron" size={17} aria-hidden="true"/></summary>{content}
    </details>;
}

export function AdvanceBookingReport(props: {movie: BoxOfficeMovie; initialLanguage: string}) {
    return isKingIndia(props.movie) ? <KingIndiaReport {...props}/> : <StandardAdvanceReport {...props}/>;
}

function StandardAdvanceReport({ movie, initialLanguage }: { movie: BoxOfficeMovie; initialLanguage: string }) {
    const overall = movie.advanceReport!;
    const reports = [overall, ...(movie.advanceDayReports || [])];
    const [period, setPeriod] = useState('all'), [language, setLanguage] = useState(initialLanguage.toLowerCase()), [excluded, setExcluded] = useState(false);
    useEffect(()=>setLanguage(initialLanguage.toLowerCase()),[initialLanguage]);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const report = reports.find(item => (item.showDate || 'all') === period) || overall;
    useEffect(()=>{if(report.blockedSeatAdjustments===false){setExcluded(false);setFiltersOpen(false);}},[report.blockedSeatAdjustments]);
    const languages = [...new Set([...(movie.source.availableLanguages || []).map(value => value.toLowerCase()), ...(overall.formats || []).map(row => row.language!).filter(Boolean), ...(movie.advanceHeadline?.languageTotals || []).map(row => row.language!).filter(Boolean)])];
    const activeLanguage = languages.includes(language) ? language : 'all';
    const formats = (report.formats || []).filter(row => activeLanguage === 'all' || row.language === activeLanguage);
    const published = report.languageTotals?.find(row => row.language === activeLanguage);
    const cities = (report.cities || []).filter(row => row.language === activeLanguage);
    const sum = (field: 'gross' | 'tickets' | 'shows') => formats.length && formats.every(row => field === 'shows' ? row.shows != null : observation(row[field], excluded) != null)
        ? Number(formats.reduce((value, row) => value + (field === 'shows' ? row.shows! : observation(row[field], excluded)!), 0).toFixed(8)) : null;
    const all = activeLanguage === 'all';
    const headline = period === 'all' ? newerAdvanceHeadline(movie) : null;
    const headlineRow = headline ? advanceHeadlineForLanguage(movie,headline,activeLanguage) : null;
    const gross = headline ? headlineRow ? observation(headlineRow.gross, excluded) : null : all ? observation(report.summary.gross, excluded) : (published && observation(published.gross, excluded)) ?? sum('gross');
    const tickets = headline ? headlineRow ? observation(headlineRow.tickets, excluded) : null : all ? observation(report.summary.tickets, excluded) : (published && observation(published.tickets, excluded)) ?? sum('tickets');
    const shows = headline ? headlineRow?.shows ?? null : all ? report.summary.shows : published?.shows ?? sum('shows');
    const coverage = headline ? headline.summary : report.summary;
    const coverageMetric = validCoverage(coverage.cinemas)
        ? { label: all ? 'Cinemas' : 'Cinemas (all)', value: number(coverage.cinemas), note: 'Cinema coverage is reported across all languages.' }
        : validCoverage(coverage.cities)
            ? { label: all ? 'Cities' : 'Cities (all)', value: number(coverage.cities), note: 'City coverage is reported across all languages.' }
            : null;
    const reportCoverage = [
        ...(validCoverage(report.summary.cinemas) ? [`${number(report.summary.cinemas)} cinemas`] : []),
        ...(validCoverage(report.summary.cities) ? [`${number(report.summary.cities)} cities`] : []),
    ];
    const scope = `${title(activeLanguage)} · ${report.periodLabel}`;
    const delayed = movie.stale || movie.advanceReportUnavailable || movie.advanceDayReportsUnavailable;
    return <section aria-label="Detailed advance bookings">
        <BoxOfficeHero movie={movie} language={title(activeLanguage)} artworkLanguage={initialLanguage} status="Advance booking" label="Total advance gross" amount={advanceGross(gross)}
            metrics={[
                ...(tickets != null ? [{ label: 'Tickets sold', value: number(tickets), displayValue: compactTickets(tickets) }] : []),
                ...(shows != null ? [{ label: 'Shows', value: number(shows) }] : []),
                ...(coverageMetric ? [coverageMetric] : []),
            ]}
            scope={`${title(activeLanguage)} · ${report.showDate ? report.periodLabel : 'All dates'}${excluded ? ' · Blocked seats excluded' : ''}`} observedAt={headline?.dataAsOf || report.dataAsOf || report.updatedAt} delayed={headline ? Date.now() - Date.parse(headline.importedAt) >= advanceFreshnessMs(movie) : delayed}/>
        {headline && <p className="bo-empty px-1">Live total updated ahead of the detailed report. Breakdowns below are from {new Date(report.dataAsOf || report.updatedAt || report.importedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} IST.</p>}
        {(movie.advanceReportUnavailable || movie.advanceDayReportsUnavailable) && <p role="status" className="bo-empty px-1">Detailed refresh delayed · Showing the last verified reports.</p>}
        <section className="bo-card bo-controls" aria-label="Explore bookings">
            <h2 className="bo-control-title">Explore bookings<SlidersHorizontal size={16} className="text-primary" aria-hidden="true"/></h2>
            <div className="bo-controls-grid">
                <label className="bo-select"><span className="sr-only">Language</span><select aria-label="Advance report language" value={activeLanguage} onChange={event => setLanguage(event.target.value)}><option value="all">All languages</option>{languages.map(item => <option key={item} value={item}>{title(item)}</option>)}</select><ChevronDown size={16} aria-hidden="true"/></label>
                <label className="bo-select"><span className="sr-only">Show dates</span><select aria-label="Advance report period" value={period} onChange={event => setPeriod(event.target.value)}><option value="all">{overall.showDate?`${overall.periodLabel} · ${date(overall.showDate)}`:'All dates'}</option>{reports.filter(item => item.showDate && item!==overall).map(item => <option key={item.sourceUrl} value={item.showDate!}>{item.periodLabel} · {date(item.showDate!)}</option>)}</select><ChevronDown size={16} aria-hidden="true"/></label>
                {report.blockedSeatAdjustments!==false && <button className="bo-filter-button" type="button" aria-haspopup="dialog" aria-expanded={filtersOpen} data-active={excluded} onClick={() => setFiltersOpen(true)}><SlidersHorizontal size={15} aria-hidden="true"/>Filters{excluded && <span className="sr-only"> · Blocked seats excluded</span>}</button>}
            </div>
        </section>
        <Breakdown key={`formats:${period}:${activeLanguage}`} heading="Languages & formats" scope={scope} rows={formats} excluded={excluded} kind="format"/>
        {overall.breakdownDataAsOf && <p className="bo-empty px-1">Detailed breakdowns last verified {new Date(overall.breakdownDataAsOf).toLocaleString('en-IN', {timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})} IST.</p>}
        {!overall.dates ? <section className="bo-card bo-section" role="status"><p className="bo-empty">Loading booking breakdowns…</p></section> : <>
        <Breakdown key={`cities:${period}:${activeLanguage}`} heading="Top cities" scope={scope} rows={cities} excluded={excluded} kind="city" regions={(report.states || []).map(row => row.label)}/>
        <Breakdown key={`states:${period}`} heading="States" scope={`All languages · ${report.periodLabel}`} rows={report.states || []} excluded={excluded}/>
        <Breakdown key={`times:${period}`} heading="Show times" scope={`All languages · ${report.periodLabel}`} rows={report.showTimes || []} excluded={excluded}/>
        <Breakdown key={`bands:${period}`} heading="Show availability" scope={`All languages · ${report.periodLabel} · Including blocked seats`} rows={report.fillBands || []} excluded={false} kind="band"/>
        <Breakdown heading="By show date" scope="All languages · All dates on sale" rows={overall.dates || []} excluded={excluded} kind="date"/>
        </>}
        <details className="bo-info"><summary>About these figures<ChevronDown className="bo-chevron" size={15} aria-hidden="true"/></summary><div>
            <p>India · Online advance sales · INR. {report.blockedSeatAdjustments===false?'Blocked-seat adjustments are not published.':`${excluded ? 'Excluding' : 'Including'} cinema-blocked seats.`}</p>
            {reportCoverage.length > 0 && <p>All-language coverage: {reportCoverage.join(' · ')}. Coverage is not published separately for each language.</p>}
            {!all && <p>Language figures include every reported format. Figures may be rounded. Unpublished values are shown as unavailable.</p>}
            <p>City tables show the source's named top cities and grouped Others totals. Groups are listed after ranked cities. State, show-time and availability figures cover all languages. These breakdowns describe the same sales and must not be added together.</p>
            <Metrics items={[
                ['Exact tickets sold · selected report', number(all ? observation(report.summary.tickets, excluded) : (published && observation(published.tickets, excluded)) ?? sum('tickets'))], ['Shows · selected report', number(all ? report.summary.shows : published?.shows ?? sum('shows'))],
                ['Overall occupancy', observation(report.summary.occupancy, excluded) == null ? 'Unavailable' : `${number(observation(report.summary.occupancy, excluded))}%`],
                ['Sold-out shows · all languages', number(report.summary.soldOut)],
            ]}/>
        </div></details>
        <BoxOfficeFiltersSheet isOpen={filtersOpen} onClose={() => setFiltersOpen(false)} excluded={excluded} onExcludedChange={setExcluded}/>
    </section>;
}


function KingDailyDetails({report}: {report: AdvanceReport}) {
    const [excluded, setExcluded] = useState(false);
    const [language, setLanguage] = useState('all');
    const {summary, cities = [], states = [], formats = [], languageTotals = [], showTimes = [], fillBands = []} = report;
    const languages = [...new Set(cities.map(row => row.language || 'all'))];
    const selected = languages.includes(language) ? language : languages[0];
    const ranked = cities.filter(row => (row.language || 'all') === selected);
    const scope = report.periodLabel + (report.showDate ? ' · ' + date(report.showDate) : '');
    const metrics: [string, string][] = [];
    const coverage: [string, number | null | undefined][] = [
        ['Cities',summary.cities], ['Theatres',summary.cinemas], ['Shows',summary.shows],
        ['Sold-out shows',summary.soldOut], ['Housefull shows',summary.housefull],
    ];
    for (const [label, value] of coverage) if (value != null) metrics.push([label,number(value)]);
    const labels = (rows: AdvanceRow[]) => rows.map(row => ({...row,label:title(row.label)}));
    const hasSplit = [...cities,...states,...formats,...languageTotals,...showTimes].some(row => row.gross.withoutBlocked != null);
    const details = {scope, excluded:hasSplit && excluded, hideMissing:true};
    return <>
        <section className="bo-card bo-section bo-india-details" aria-label="India booking details">
            <h2 className="bo-section-title">India booking details</h2>
            <p className="bo-section-scope mb-2">{scope} · All languages</p>
            <Metrics items={metrics}/>
            {report.dataAsOf && <p className="bo-section-scope">Breakdown updated {boxOfficeTimestamp(report.dataAsOf)}</p>}
            {hasSplit && <div role="group" aria-label="Breakdown figures" className="bo-pic-switch">
                <button type="button" aria-pressed={!excluded} onClick={() => setExcluded(false)}>With blocked seats</button>
                <button type="button" aria-pressed={excluded} onClick={() => setExcluded(true)}>Without blocked seats</button>
            </div>}
        </section>
        {!!languageTotals.length && <Breakdown {...details} heading="Languages" rows={labels(languageTotals)} kind="opening"/>}
        {!!formats.length && <Breakdown {...details} heading="Formats" rows={labels(formats)} kind="opening"/>}
        {languages.length > 1 && <label className="bo-select block">
            <select aria-label="City language" value={selected} onChange={event => setLanguage(event.target.value)}>
                {languages.map(value => <option key={value} value={value}>Cities · {title(value)}</option>)}
            </select><ChevronDown size={16} aria-hidden="true"/>
        </label>}
        {!!ranked.length && <Breakdown {...details} key={selected} heading="Top cities" scope={scope+' · '+title(selected)}
            rows={ranked} kind="city" regions={states.map(row=>row.label)}/>}
        {!!states.length && <Breakdown {...details} heading="States" rows={states}/>}
        {!!showTimes.length && <Breakdown {...details} heading="Show times" rows={showTimes}/>}
        {!!fillBands.length && <Breakdown {...details} heading="Show occupancy" rows={fillBands} kind="band" excluded={false}/>}
    </>;
}

function KingIndiaReport({movie, initialLanguage}: {movie: BoxOfficeMovie; initialLanguage: string}) {
    const [today, setToday] = useState(() => boxOfficeToday());
    const [choice, setChoice] = useState<{date:string; today:string}>();
    useEffect(() => {
        const sync = () => setToday(boxOfficeToday());
        const midnight = Date.parse(today+'T00:00:00+05:30') + 86400000;
        const timer = setTimeout(sync, Math.max(0, midnight - Date.now()));
        document.addEventListener('visibilitychange', sync);
        return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', sync); };
    }, [today]);
    const tracker = movie.advanceReport?.kingDays;
    const next = kingNextDay(movie, today);
    const days = tracker?.days.filter(row => row.day > 1) || [];
    const selected = choice?.today === today ? choice.date : next?.showDate;
    const day = days.find(row => row.showDate === selected);
    const detail = day && movie.advanceDayReports?.find(report=>report.showDate===day.showDate);
    const opening = movie.source.releaseDate!;
    return <>
        {days.length > 0 && <section className="bo-card bo-controls mb-3" aria-label="Explore bookings">
            <h2 className="bo-control-title">Day-wise bookings</h2>
            <label className="bo-select mt-2 block">
                <select aria-label="Advance report period" value={day?.showDate || opening}
                    onChange={event => setChoice({date:event.target.value,today})}>
                    <option value={opening}>Day 1 · {date(opening)}</option>
                    {days.map(row => <option key={row.showDate} value={row.showDate}>Day {row.day} · {date(row.showDate)}</option>)}
                </select>
                <ChevronDown size={16} aria-hidden="true"/>
            </label>
        </section>}
        {day && tracker ? <section aria-label="Detailed advance bookings">
            <BoxOfficeHero movie={movie} language="All languages" artworkLanguage={initialLanguage}
                status="Advance booking" label={<>All India advance gross · Day {day.day} · {date(day.showDate)}</>}
                amount={advanceGross(day.gross)} metrics={[]} observedAt={tracker.dataAsOf}
                delayed={movie.stale || Date.now()-Date.parse(tracker.importedAt)>=advanceFreshnessMs(movie)}
                scope={number(day.shows)+' shows · All languages'}
                comparison={<dl className="bo-india-gross" aria-label="All India daily gross">
                    <div>
                        <dt>With blocked seats</dt>
                        <dd className="bo-headline" data-box-office-headline>{advanceGross(+day.gross.toFixed(2))}</dd>
                        <dd>{number(day.tickets)} tickets</dd>
                        <dd>{number(day.occupancy)}% occupancy</dd>
                    </div>
                    <div>
                        <dt>Without blocked seats</dt>
                        <dd className="bo-headline">{advanceGross(+day.soldGross.toFixed(2))}</dd>
                        <dd>{number(day.soldTickets)} tickets</dd>
                        <dd>{number(day.soldOccupancy)}% occupancy</dd>
                    </div>
                </dl>}/>
            <KingPic key={day.showDate} pic={movie.advanceReport?.picDays?.reports.find(row=>row.showDate===day.showDate)}
                scope={`Day ${day.day} · ${date(day.showDate)}`}/>
            {detail && <KingDailyDetails key={day.showDate+'-details'} report={detail}/> }
        </section> : <KingOpeningDay movie={movie} initialLanguage={initialLanguage}/>}
    </>;
}

// Language, format and territory tables are parallel views of opening day.
// No language-by-city or blocked-seat figures can be inferred from them.
function KingOpeningDay({ movie, initialLanguage }: {movie: BoxOfficeMovie; initialLanguage: string}) {
    const report = movie.advanceReport!;
    const {summary, indiaWithoutBlocked: sold, cities, states, areas, areaTotal, languageTotals, formats} = report;
    const scope = 'Opening day · ' + new Date(movie.source.releaseDate+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short'});
    const metrics: [string, string][] = [];
    if (summary.averageTicketPrice != null) metrics.push(['Average ticket price', '₹'+number(summary.averageTicketPrice)]);
    if (summary.occupancy.value != null) metrics.push(['Occupancy', number(summary.occupancy.value)+'%']);
    if (summary.cities != null) metrics.push(['Cities', number(summary.cities)]);
    if (sold && summary.cinemas != null) metrics.push(['Theatres', number(summary.cinemas)]);
    if (summary.fastFilling != null) metrics.push(['Fast-filling shows', number(summary.fastFilling)]);
    if (summary.housefull != null) metrics.push(['Housefull shows', number(summary.housefull)]);
    return <section aria-label="Detailed advance bookings">
        <BoxOfficeHero movie={movie} language="All languages" artworkLanguage={initialLanguage}
            status="Advance booking" label={<>All India advance gross <span className="inline-block normal-case">(OPENING DAY 24th Dec)</span></>} amount={advanceGross(summary.gross.value)}
            comparison={sold && <dl className="bo-india-gross" aria-label="All India opening-day gross">
                <div>
                    <dt>With blocked seats</dt>
                    <dd className="bo-headline" data-box-office-headline>{advanceGross(summary.gross.value)}</dd>
                    <dd>{number(summary.tickets.value)} tickets</dd>
                    <dd>{number(summary.shows)} shows</dd>
                    <dd className="bo-section-scope">{boxOfficeTimestamp(report.dataAsOf)}</dd>
                </div>
                <div>
                    <dt>Without blocked seats</dt>
                    <dd className="bo-headline">{advanceGross(Number(sold.gross.toFixed(2)))}</dd>
                    <dd>{number(sold.tickets)} tickets</dd>
                    <dd>{number(sold.shows)} shows</dd>
                    <dd className="bo-section-scope">{boxOfficeTimestamp(sold.dataAsOf)}</dd>
                </div>
            </dl>}
            metrics={sold ? [] : [
                {label:'Tickets booked', value:number(summary.tickets.value)},
                {label:'Shows', value:number(summary.shows)},
                {label:'Theatres', value:number(summary.cinemas)},
             ]} scope={sold ? 'Show coverage and update times differ between reports.' : scope} observedAt={sold ? null : report.dataAsOf} delayed={movie.stale}/>
        <KingPic opening pic={report.pic?.showDate===report.showDate ? report.pic : undefined} scope={scope}/>
        <section className="bo-card bo-section bo-india-details" aria-label="India booking details">
            <h2 className="bo-section-title">India booking details</h2>
            <p className="bo-section-scope mb-2">{scope} · All languages</p>
            <Metrics items={metrics}/>
        </section>
        {!!languageTotals?.length && <Breakdown openingDay heading="Languages" scope={scope} rows={languageTotals} excluded={false} kind="opening"/>}
        {!!formats?.length && <Breakdown openingDay heading="Formats" scope={scope} rows={formats} excluded={false} kind="opening"/>}
        {!!cities?.length && <Breakdown openingDay heading="Top cities" scope={`${cities.length} of ${number(summary.cities)} cities · All languages`} rows={cities} excluded={false} kind="city"/>}
        {!!states?.length && <Breakdown openingDay heading="States" scope={scope+' · All languages'} rows={states} excluded={false}/>}
        {!!areas?.length && areaTotal && <Breakdown openingDay heading="Andhra Pradesh & Telangana" rows={areas} excluded={false}
            scope={`${advanceGross(areaTotal.gross.value)} · ${number(areaTotal.tickets.value)} tickets · ${number(areaTotal.shows)} shows`}/>}
        <details className="bo-info"><summary>About these figures<ChevronDown className="bo-chevron" size={15} aria-hidden="true"/></summary>
            <div><p>India advance bookings for opening day, in INR. Cinema chains, languages, formats and regions cover overlapping sales. Their totals should not be added together.</p>
            {areaTotal && <p>Territory shares are percentages of the combined Andhra Pradesh and Telangana gross.</p>}</div>
        </details>
    </section>;
}

function KingPic({pic, scope, opening=false}: {pic?: KingPicReport; scope: string; opening?: boolean}) {
    const [withBlocked, setWithBlocked] = useState(false);
    if (!pic || ![pic.shows,pic.theatres,pic.trackedGross,pic.trackedTickets,
        ...[pic.sold,pic.inclusive].flatMap(row=>[row?.gross,row?.net,row?.tickets,row?.seats])].every(n=>Number.isFinite(n)&&n>0)) return null;
    const current = withBlocked ? pic.inclusive : pic.sold;
    const figures = opening ? kingPicFigures(current.tickets, current.gross)
        : {...current, averagePrice: Math.round(current.gross * 1e7 / current.tickets)};
    const share = withBlocked ? picShare(figures.gross, pic.trackedGross) : picShare(figures.tickets, pic.trackedTickets);
    const money = (value: number | null) => advanceGross(value == null ? null : Number(value.toFixed(2)));
    return <section className="bo-card bo-section bo-pic" aria-label="PIC advance bookings">
        <header className="flex flex-wrap items-center gap-2">
            <h2 className="bo-market-tag">PIC</h2>
            <span className="text-sm font-semibold">PVR · INOX · Cinepolis</span>
        </header>
        <p className="bo-section-scope">{scope}</p>
        <div role="group" aria-label="PIC figures" className="bo-pic-switch">
            <button type="button" aria-pressed={!withBlocked} onClick={() => setWithBlocked(false)}>Without blocked seats</button>
            <button type="button" aria-pressed={withBlocked} onClick={() => setWithBlocked(true)}>With Blocked Seats</button>
        </div>
        <div aria-live="polite" aria-atomic="true">
            <dl className="bo-headline-metrics">
                <div><dt>{withBlocked ? 'Tickets booked' : 'Tickets sold'}</dt><dd>{number(figures.tickets)}</dd></div>
                <div><dt>PIC gross</dt><dd>{money(figures.gross)}</dd></div>
                <div><dt>PIC net</dt><dd>{money(current.net)}</dd></div>
            </dl>
            {share != null && <>
                <p className="mt-3 text-xs text-muted-foreground"><strong className="text-foreground">{number(share)}%</strong>
                    {withBlocked ? ' of India gross in tracked shows' : ' of '+number(pic.trackedTickets)+' tickets sold in tracked shows'}</p>
                <progress className="bo-occupancy" max={100} value={share}
                    aria-label={withBlocked ? 'PIC share of India advance gross' : 'PIC share of tickets without blocked seats'}/>
            </>}
            {withBlocked && <Metrics items={[
                ['Average ticket price', '₹'+number(figures.averagePrice)], ['Occupancy', number(picShare(current.tickets,current.seats))+'%'],
                ['Shows', number(pic.shows)], ['Theatres', number(pic.theatres)],
            ]}/>}
            <p className="bo-section-scope">Updated {boxOfficeTimestamp(pic.dataAsOf)}</p>
        </div>
    </section>;
}
