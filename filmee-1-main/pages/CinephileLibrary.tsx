import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNetworkRevalidation } from '../hooks/useNetworkRevalidation';
import { AlertCircle, ArrowLeft, Building2, Database, ExternalLink, Film, Search, ShieldAlert } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui';
import {
    CINEPHILE_LISTS,
    getCinephileDataset,
    readCinephileDatasetCache,
    type CinephileDataset,
    type CinephileListId,
} from '../services/cinephileDataService';

const DEFAULT_LIST: CinephileListId = 'imax-movies';

const normalizeListId = (value: string | null): CinephileListId => (
    CINEPHILE_LISTS.some((item) => item.id === value) ? value as CinephileListId : DEFAULT_LIST
);

const primaryValue = (row: Record<string, string>, headers: string[]): string => (
    row['Movie Name'] || row.Movie || row.Venue || row.Audi || row[headers[0]] || 'Record'
);

export default function CinephileLibrary() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const activeId = normalizeListId(searchParams.get('list'));
    const [dataset, setDataset] = useState<CinephileDataset | null>(() => readCinephileDatasetCache(activeId) ?? null);
    const [query, setQuery] = useState('');
    const [loading, setLoading] = useState(() => !readCinephileDatasetCache(activeId));
    const [error, setError] = useState(false);
    const [retryCount, setRetryCount] = useState(0);
    const datasetRef = useRef(dataset);
    datasetRef.current = dataset;
    useNetworkRevalidation(() => setRetryCount(count => count + 1));

    useEffect(() => {
        const controller = new AbortController();
        const cached = readCinephileDatasetCache(activeId);
        const retained = datasetRef.current?.definition.id === activeId ? datasetRef.current : null;
        setDataset(cached ?? retained);
        setLoading(!cached && !retained);
        setError(false);
        void getCinephileDataset(activeId, controller.signal)
            .then(value => { if (!controller.signal.aborted) setDataset(value); })
            .catch((loadError) => {
                if (!controller.signal.aborted) setError(!cached && !retained);
            })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [activeId, retryCount]);

    const filteredRows = useMemo(() => {
        if (!dataset) return [];
        const normalizedQuery = query.trim().toLocaleLowerCase();
        if (!normalizedQuery) return dataset.rows;
        return dataset.rows.filter((row) => Object.values(row).some((value) => (
            value.toLocaleLowerCase().includes(normalizedQuery)
        )));
    }, [dataset, query]);

    const selectList = (id: CinephileListId) => {
        setQuery('');
        setSearchParams({ list: id });
    };

    return (
        <div className="min-h-dvh bg-background pb-32 text-foreground">
            <header className="sticky top-0 z-40 border-b border-border/70 bg-background/92 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
                <div className="mx-auto flex min-h-14 max-w-7xl items-center gap-3 px-3 py-2 sm:px-6">
                    <button type="button" onClick={() => navigate('/experience')} aria-label="Back to Experience" className="pressable grid h-11 w-11 place-items-center rounded-[10px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                        <ArrowLeft className="h-5 w-5" />
                    </button>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2"><Database className="h-5 w-5 text-primary" /><span className="text-sm font-extrabold">Cinephile Library</span></div>
                        <p className="truncate text-[11px] text-muted-foreground">Ratios, formats, projectors, and screens</p>
                    </div>
                </div>
            </header>

            <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 pb-10 pt-7 outline-none sm:px-7 sm:pt-10">
                <section className="max-w-3xl">
                    <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-primary">Technical cinema database</p>
                    <h1 className="mt-2 text-3xl font-black tracking-[-0.04em] sm:text-5xl">The details that change the picture.</h1>
                    <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">Compare theatrical aspect ratios, IMAX programs, projection systems, premium HDR releases, and auditorium geometry.</p>
                </section>

                <section className="mt-8" aria-label="Cinephile data lists">
                    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
                        {CINEPHILE_LISTS.map((list) => (
                            <button
                                key={list.id}
                                type="button"
                                onClick={() => selectList(list.id)}
                                aria-pressed={activeId === list.id}
                                className={`min-h-11 shrink-0 rounded-full border px-4 text-xs font-extrabold transition-colors ${activeId === list.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground'}`}
                            >
                                {list.shortTitle}
                            </button>
                        ))}
                    </div>
                </section>

                <section className="mt-6 overflow-hidden rounded-2xl border border-border bg-card">
                    <div className="border-b border-border p-4 sm:p-6">
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                            <div className="max-w-2xl">
                                <div className="flex items-center gap-2 text-primary">
                                    {dataset?.definition.category === 'Cinemas' ? <Building2 className="h-4 w-4" /> : <Film className="h-4 w-4" />}
                                    <span className="text-[10px] font-black uppercase tracking-[0.16em]">{dataset?.definition.category || 'Technical data'}</span>
                                </div>
                                <h2 className="mt-1.5 text-xl font-black sm:text-2xl">{dataset?.definition.title || CINEPHILE_LISTS.find((item) => item.id === activeId)?.title}</h2>
                                <p className="mt-1 text-xs leading-5 text-muted-foreground">{dataset?.definition.description || CINEPHILE_LISTS.find((item) => item.id === activeId)?.description}</p>
                            </div>
                            <label className="relative block w-full lg:w-80">
                                <span className="sr-only">Search this list</span>
                                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search every field" className="h-11 w-full rounded-xl border border-border bg-background pl-10 pr-4 text-sm outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20" />
                            </label>
                        </div>
                    </div>

                    {error ? (
                        <div className="px-6 py-14 text-center" role="alert">
                            <AlertCircle className="mx-auto h-8 w-8 text-red-500" />
                            <h3 className="mt-3 font-black">The live technical list could not be loaded</h3>
                            <p className="mx-auto mt-1 max-w-lg text-xs leading-5 text-muted-foreground">The source may be temporarily unavailable. Current Filmee movie recommendations are still available on the Experience screen.</p>
                            <Button variant="outline" className="mt-5" onClick={() => setRetryCount(value => value + 1)}>Retry</Button>
                        </div>
                    ) : loading ? (
                        <div className="space-y-2 p-4 sm:p-6" aria-label="Loading cinephile data">
                            {Array.from({ length: 8 }, (_, index) => <div key={index} className="h-12 animate-pulse rounded-xl bg-muted" />)}
                        </div>
                    ) : dataset ? (
                        <>
                            <div className="flex items-center justify-between border-b border-border bg-muted/25 px-4 py-2.5 text-[11px] font-bold text-muted-foreground sm:px-6">
                                <span>{filteredRows.length} of {dataset.rows.length} records</span>
                                {dataset.lastModified ? <span>Source updated {new Date(dataset.lastModified).toLocaleDateString()}</span> : null}
                            </div>

                            <div className="divide-y divide-border md:hidden">
                                {filteredRows.map((row, rowIndex) => (
                                    <article key={`${primaryValue(row, dataset.headers)}-${rowIndex}`} className="p-4">
                                        <h3 className="text-sm font-black">{primaryValue(row, dataset.headers)}</h3>
                                        <dl className="mt-3 grid gap-2">
                                            {dataset.headers.filter((header) => row[header] && row[header] !== primaryValue(row, dataset.headers)).map((header) => (
                                                <div key={header} className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-3 text-xs leading-5">
                                                    <dt className="text-muted-foreground">{header}</dt>
                                                    <dd className="font-semibold text-foreground">{row[header]}</dd>
                                                </div>
                                            ))}
                                        </dl>
                                    </article>
                                ))}
                            </div>

                            <div className="hidden overflow-x-auto md:block">
                                <table className="w-full min-w-max border-collapse text-left text-xs">
                                    <thead className="sticky top-0 bg-muted/70 text-muted-foreground">
                                        <tr>{dataset.headers.map((header) => <th key={header} className="border-b border-border px-4 py-3 font-extrabold">{header}</th>)}</tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {filteredRows.map((row, rowIndex) => (
                                            <tr key={`${primaryValue(row, dataset.headers)}-${rowIndex}`} className="align-top hover:bg-muted/25">
                                                {dataset.headers.map((header, columnIndex) => <td key={header} className={`max-w-sm whitespace-normal px-4 py-3 leading-5 ${columnIndex === 0 ? 'font-extrabold text-foreground' : 'font-medium text-muted-foreground'}`}>{row[header] || '—'}</td>)}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {!filteredRows.length ? <div className="px-6 py-12 text-center text-sm text-muted-foreground">No records match “{query}”.</div> : null}
                        </>
                    ) : null}
                </section>

                {dataset ? (
                    <aside className="mt-4 flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 text-xs leading-5 text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:p-5">
                        <div className="flex items-start gap-2.5"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /><p>This is a live, community-maintained reference and may contain errors. Verify critical details with the cinema operator or format owner before booking.</p></div>
                        <a href={dataset.definition.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 shrink-0 items-center gap-2 self-start rounded-lg border border-border bg-card px-3 font-bold text-foreground hover:bg-muted">View original source <ExternalLink className="h-3.5 w-3.5" /></a>
                    </aside>
                ) : null}
            </main>
        </div>
    );
}
