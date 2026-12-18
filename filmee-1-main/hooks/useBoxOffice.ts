import { useEffect, useMemo, useState } from 'react';
import { useRouteVisible } from '../components/RouteVisibility';
import { fetchBoxOffice, type BoxOfficeMovie } from '../services/boxOfficeService';
import { cacheBoxOffice, getCachedBoxOffice, subscribeBoxOfficeCache } from '../utils/boxOfficeCache';
import { keepNewerBoxOfficeFigures } from '../utils/advanceReportFreshness';
import {KING_INDIA_ID} from '../utils/kingAdvance.js';
import {ramayanaCheckDue} from '../utils/ramayanaAdvance.js';

interface State { key: string; movies: BoxOfficeMovie[] | null; error: boolean; refreshing:boolean }

export function useBoxOffice(language: string, movie?: string, enabled=true) {
    const visible = useRouteVisible();
    const key = `${language}:${movie || 'catalog'}`;
    const cached = useMemo(() => getCachedBoxOffice(language, movie), [language, movie]);
    const [state, setState] = useState<State>(() => ({ key, movies: cached, error: false, refreshing:false }));
    const [retry, setRetry] = useState(0);

    useEffect(()=>subscribeBoxOfficeCache(language,movie,()=>{
        setState(previous=>previous.key===key ? {...previous,movies:getCachedBoxOffice(language,movie)} : previous);
    }),[key,language,movie]);

    useEffect(() => {
        if (!visible || !enabled) return;
        let active = true;
        let controller: AbortController | undefined;
        let timeout: ReturnType<typeof setTimeout> | undefined;
        let resumeTimer: ReturnType<typeof setTimeout> | undefined;
        let pollTimer: ReturnType<typeof setTimeout> | undefined;
        let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
        const poll = () => {
            pollTimer = setTimeout(() => {
                if (document.visibilityState !== 'hidden') refresh();
                poll();
            }, movie === KING_INDIA_ID ? 60_000 : 5 * 60_000);
        };
        const refresh = (attempt=0) => {
            controller?.abort();
            clearTimeout(timeout);
            clearTimeout(recoveryTimer);
            const request = new AbortController();
            controller = request;
            setState(previous => ({ key, movies: getCachedBoxOffice(language,movie) || (previous.key === key ? previous.movies : null), error: false, refreshing:true }));
            const failed = () => {
                if(!active || controller!==request)return;
                const retrying=attempt<2;
                setState(previous => previous.key === key ? {...previous,error:!retrying,refreshing:retrying,
                    movies:retrying ? previous.movies : previous.movies?.map(item=>({...item,stale:true})) ?? null} : previous);
                recoveryTimer=setTimeout(()=>{
                    if(document.visibilityState!=='hidden')refresh(retrying ? attempt+1 : 0);
                },retrying ? [400,1200][attempt] : 30_000);
            };
            // A suspended connection must eventually offer recovery, not pulse forever.
            timeout = setTimeout(() => { request.abort(); if (active && controller === request) failed(); }, 12_000);
            fetchBoxOffice(request.signal, language, movie).then(movies => {
                if (!active || request.signal.aborted) return;
                const verified = keepNewerBoxOfficeFigures(getCachedBoxOffice(language, movie), movies);
                const saved=cacheBoxOffice(verified, language, movie);
                setState({ key, movies: saved || verified, error: false, refreshing:false });
                // An overdue prepared response starts backend recovery. Recheck
                // soon without clearing the current figures or booking controls.
                const recent=new Date(Date.now()-30*86400000).toISOString().slice(0,10);
                if(movies.some(item=>ramayanaCheckDue(item) || item.overseasAdvance && (item.stale || item.overseasAdvanceUnavailable) || item.source.advanceBookingUrl && (item.source.releaseDate || '')>=recent && (item.stale || item.advanceReport && (item.advanceReportUnavailable || item.advanceDayReportsUnavailable)))){
                    recoveryTimer=setTimeout(()=>{
                        if(document.visibilityState!=='hidden')refresh();
                    },30_000);
                }
            }).catch(() => {
                if (active && !request.signal.aborted) failed();
            }).finally(() => { if (controller === request) clearTimeout(timeout); });
        };
        const resume = () => {
            if (document.visibilityState === 'hidden' || resumeTimer !== undefined) return;
            resumeTimer = setTimeout(() => { resumeTimer = undefined; refresh(); }, 0);
        };
        refresh();
        poll();
        document.addEventListener('visibilitychange', resume);
        window.addEventListener('pageshow', resume);
        window.addEventListener('online', resume);
        return () => {
            active = false;
            controller?.abort();
            clearTimeout(timeout);
            clearTimeout(resumeTimer);
            clearTimeout(pollTimer);
            clearTimeout(recoveryTimer);
            document.removeEventListener('visibilitychange', resume);
            window.removeEventListener('pageshow', resume);
            window.removeEventListener('online', resume);
        };
    }, [key, language, movie, retry, visible, enabled]);

    // Never paint a previous language or another film while an effect catches up.
    return { ...(state.key === key ? state : { key, movies: cached, error: false, refreshing:true }), retry: () => setRetry(value => value + 1) };
}
