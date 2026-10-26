import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoxOfficeMovie } from '../services/boxOfficeService';
import {movieWithLiveHeadline} from './helpers/advanceHeadline';

const film = (id = 'film-1'): BoxOfficeMovie => ({
    source: { id, sourceName: 'Verified source', sourceMovieId: id, canonicalUrl: '', verifiedTitle: id,
        releaseYear: 2026, releaseDate: '2026-10-01', filmeeMovieId: null, tmdbId: null, posterPath: null,
        lastSuccessfulFetch: '2026-10-01T10:00:00Z', sourceUpdatedAt: null },
    records: [], lastCheckedAt: '2026-10-01T10:00:00Z', stale: false, storage: 'firestore',
});

describe('optional public Box Office cache', () => {
    beforeEach(() => { vi.resetModules(); localStorage.clear(); vi.restoreAllMocks(); });
    it('retains a released film with more than a thousand daily language and aggregate records',async()=>{
        const cache=await import('../utils/boxOfficeCache'),movie=film('long-history');
        movie.records=Array.from({length:1200},(_,i)=>({id:`row-${i}`,movieId:movie.source.id,collectionDate:'2026-10-01',reportingPeriod:'2026-10-01',releaseDay:1,territory:'India',language:i%2?'hindi':'all',currency:'INR',metric:'india_net',scope:'daily',amount:1,unit:'crore',status:null,sourceUrl:'',importedAt:'2026-10-01T10:00:00Z'}));
        cache.cacheBoxOffice([movie],'All',movie.source.id);
        expect(cache.getCachedBoxOffice('All',movie.source.id)?.[0].records).toHaveLength(1200);
    });
    it('updates existing catalogue entries across languages after a fresh detail read and persists their figures',async()=>{
        const cache=await import('../utils/boxOfficeCache');
        const old=movieWithLiveHeadline();old.advanceHeadline!.dataAsOf='2026-10-12T12:30:00Z';
        cache.cacheBoxOffice([old,film('unrelated-hindi')],'Hindi');cache.cacheBoxOffice([old,film('unrelated-tamil')],'Tamil');
        const notified=vi.fn();const stop=cache.subscribeBoxOfficeCache('Tamil',undefined,notified);
        const fresh=structuredClone(old);fresh.advanceHeadline!.dataAsOf='2026-10-12T13:30:00Z';fresh.advanceHeadline!.summary.gross.value=30;
        cache.cacheBoxOffice([fresh],'Hindi',fresh.source.id);
        expect(notified).toHaveBeenCalledOnce();stop();
        for(const language of ['Hindi','Tamil']) {
            expect(cache.getCachedBoxOffice(language)!.find(item=>item.source.id===old.source.id)!.advanceHeadline!.summary.gross.value).toBe(30);
            expect(JSON.parse(localStorage.getItem('filmee_box_office_v1:'+language)!).movies[0].advanceHeadline.summary.gross.value).toBe(30);
            expect(cache.getCachedBoxOffice(language)!.some(item=>item.source.id==='unrelated-'+language.toLowerCase())).toBe(true);
        }
    });
    it('uses a catalogue summary immediately on first detail navigation without pretending it contains full tables',async()=>{
        const cache=await import('../utils/boxOfficeCache');const full=movieWithLiveHeadline();
        const compact={...full,advanceReport:{...full.advanceReport!,dates:undefined,cities:undefined},advanceDayReports:undefined};
        cache.cacheBoxOffice([compact],'Tamil');
        expect(cache.getCachedBoxOffice('Tamil',full.source.id)?.[0].advanceHeadline).toEqual(full.advanceHeadline);
        expect(cache.getCachedBoxOffice('Tamil',full.source.id)?.[0].advanceReport?.dates).toBeUndefined();
    });
    it('restores complete booking filters and date reports across a browser reload',async()=>{
        const cache=await import('../utils/boxOfficeCache');const full=movieWithLiveHeadline();
        cache.cacheBoxOffice([full],'Tamil',full.source.id);vi.resetModules();
        const restored=(await import('../utils/boxOfficeCache')).getCachedBoxOffice('Tamil',full.source.id)![0];
        expect(restored.advanceReport?.dates).toEqual(full.advanceReport?.dates);expect(restored.advanceDayReports).toEqual(full.advanceDayReports);
    });
    it('keeps complete detail tables when a newer catalogue observation arrives',async()=>{
        const cache=await import('../utils/boxOfficeCache');const full=movieWithLiveHeadline();
        cache.cacheBoxOffice([full],'Tamil',full.source.id);
        const compact={...full,advanceHeadline:{...full.advanceHeadline!,dataAsOf:'2026-10-12T13:30:00Z'},advanceReport:{...full.advanceReport!,dates:undefined,cities:undefined},advanceDayReports:undefined};
        cache.cacheBoxOffice([compact],'Tamil');const detail=cache.getCachedBoxOffice('Tamil',full.source.id)![0];
        expect(detail.advanceHeadline?.dataAsOf).toBe('2026-10-12T13:30:00Z');expect(detail.advanceReport?.cities).toEqual(full.advanceReport?.cities);
        expect(detail.advanceReport?.dates).toEqual(full.advanceReport?.dates);expect(detail.advanceDayReports).toEqual(full.advanceDayReports);
    });
    it('does not restore a previous tracker from persisted detail when the catalogue changes tracker',async()=>{
        const cache=await import('../utils/boxOfficeCache');const full=movieWithLiveHeadline();cache.cacheBoxOffice([full],'Tamil',full.source.id);
        const changed={...full,source:{...full.source,advanceBookingUrl:'https://www.sacnilk.com/livetracker/Another_2026_Advance-Booking-Live'},advanceReport:{...full.advanceReport!,dates:undefined,cities:undefined},advanceDayReports:undefined};
        cache.cacheBoxOffice([changed],'Tamil');const detail=cache.getCachedBoxOffice('Tamil',full.source.id)![0];
        expect(detail.source.advanceBookingUrl).toBe(changed.source.advanceBookingUrl);expect(detail.advanceReport?.dates).toBeUndefined();expect(detail.advanceDayReports).toBeUndefined();
    });
    it('does not resurrect a missing detail from an old catalogue card',async()=>{
        const cache=await import('../utils/boxOfficeCache');cache.cacheBoxOffice([film('missing')],'Hindi');
        cache.cacheBoxOffice([],'Hindi','missing');expect(cache.getCachedBoxOffice('Hindi','missing')).toBeNull();
    });
    it('protects a detail-updated catalogue from a late older HTTP response, including released collections',async()=>{
        const cache=await import('../utils/boxOfficeCache');const old=film();old.records=[{id:'worldwide',metric:'worldwide_gross',scope:'cumulative',language:'all',amount:42,importedAt:'2026-10-13T10:00:00Z'} as any];
        cache.cacheBoxOffice([old],'Hindi');const fresh=structuredClone(old);fresh.records[0].amount=47;fresh.records[0].importedAt='2026-10-13T11:00:00Z';
        cache.cacheBoxOffice([fresh],'Hindi',old.source.id);cache.cacheBoxOffice([old],'Hindi');
        expect(cache.getCachedBoxOffice('Hindi')![0].records[0].amount).toBe(47);
        const correction=structuredClone(fresh);correction.records[0].amount=46;correction.records[0].importedAt='2026-10-13T12:00:00Z';cache.cacheBoxOffice([correction],'Hindi');
        expect(cache.getCachedBoxOffice('Hindi')![0].records[0].amount).toBe(46);
        const latest=structuredClone(correction);latest.records.push({...latest.records[0],id:'new-day',scope:'daily',amount:9,importedAt:'2026-10-13T13:00:00Z'});
        cache.cacheBoxOffice([latest],'Hindi',old.source.id);cache.cacheBoxOffice([old],'Hindi',old.source.id);
        expect(cache.getCachedBoxOffice('Hindi',old.source.id)![0].records.find(row=>row.id==='new-day')?.amount).toBe(9);
    });
    it('reuses the latest same-film observation when switching to a language whose response is older',async()=>{
        const cache=await import('../utils/boxOfficeCache');const old=movieWithLiveHeadline();const fresh=structuredClone(old);
        fresh.advanceHeadline!.dataAsOf='2026-10-12T13:30:00Z';fresh.advanceHeadline!.summary.gross.value=30;
        cache.cacheBoxOffice([fresh],'Hindi');cache.cacheBoxOffice([old],'Tamil');
        expect(cache.getCachedBoxOffice('Tamil')![0].advanceHeadline!.summary.gross.value).toBe(30);
    });
    it('retains a validated live headline across reloads and rejects corrupt counts',async()=>{
        const cache=await import('../utils/boxOfficeCache');const movie=movieWithLiveHeadline();cache.cacheBoxOffice([movie],'Tamil');vi.resetModules();
        const restored=(await import('../utils/boxOfficeCache')).getCachedBoxOffice('Tamil')!;expect(restored[0].advanceHeadline).toEqual(movie.advanceHeadline);
        const corrupt=structuredClone(movie);corrupt.advanceHeadline!.summary.gross.value=NaN;cache.cacheBoxOffice([corrupt],'Tamil','corrupt');expect(cache.getCachedBoxOffice('Tamil','corrupt')).toBeNull();
    });
    it('retains valid detailed reports in session memory and rejects corrupt report arrays', async () => {
        const cache = await import('../utils/boxOfficeCache');
        const {default:seed} = await import('../server/box-office/upcoming-snapshot.json');
        const detailed={...seed.movies[0],stale:false,storage:'verified-snapshot'} as BoxOfficeMovie;
        cache.cacheBoxOffice([detailed], 'Tamil', detailed.source.id);
        expect(cache.getCachedBoxOffice('Tamil', detailed.source.id)?.[0].advanceReport?.cities).toHaveLength(27);
        const corrupt=structuredClone(detailed) as any;corrupt.advanceReport.cities='broken';
        cache.cacheBoxOffice([corrupt], 'Tamil', 'corrupt');
        expect(cache.getCachedBoxOffice('Tamil', 'corrupt')).toBeNull();
        localStorage.setItem('filmee_box_office_v1:Hindi',JSON.stringify({savedAt:Date.now(),movies:[corrupt]}));
        expect(cache.getCachedBoxOffice('Hindi')).toBeNull();
    });

    it('restores a public catalogue after a reload without changing source timestamps', async () => {
        const cache = await import('../utils/boxOfficeCache');
        cache.cacheBoxOffice([film()], 'Hindi');
        vi.resetModules();
        const restored = (await import('../utils/boxOfficeCache')).getCachedBoxOffice('Hindi');
        expect(restored).toEqual([film()]);
        expect((await import('../utils/boxOfficeCache')).getCachedBoxOffice('Tamil')).toBeNull();
    });

    it('labels older cached figures delayed and expires them after one day', async () => {
        let now = Date.now();
        vi.spyOn(Date, 'now').mockImplementation(() => now);
        const cache = await import('../utils/boxOfficeCache');
        cache.cacheBoxOffice([film()], 'Hindi');
        now += 16 * 60 * 1000;
        expect(cache.getCachedBoxOffice('Hindi')?.[0]).toEqual({ ...film(), stale: true });
        now += 24 * 60 * 60 * 1000;
        expect(cache.getCachedBoxOffice('Hindi')).toBeNull();
    });

    it('keeps film details separate from summaries, with only bounded session retention', async () => {
        const cache = await import('../utils/boxOfficeCache');
        cache.cacheBoxOffice([film('summary')], 'Hindi');
        for (let index = 0; index < 13; index++) cache.cacheBoxOffice([film(`detail-${index}`)], 'Hindi', `detail-${index}`);
        expect(cache.getCachedBoxOffice('Hindi', 'detail-0')).toBeNull();
        expect(cache.getCachedBoxOffice('Hindi', 'detail-12')?.[0].source.id).toBe('detail-12');
        expect(cache.getCachedBoxOffice('Hindi')?.[0].source.id).toBe('summary');
        vi.resetModules();
        expect((await import('../utils/boxOfficeCache')).getCachedBoxOffice('Hindi', 'detail-12')).toBeNull();
    });

    it('survives denied storage reads and writes while retaining the session result', async () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Blocked'); });
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Full'); });
        const cache = await import('../utils/boxOfficeCache');
        expect(cache.getCachedBoxOffice('Hindi')).toBeNull();
        expect(() => cache.cacheBoxOffice([film()], 'Hindi')).not.toThrow();
        expect(cache.getCachedBoxOffice('Hindi')).toEqual([film()]);
    });

    it('invalidates only the successful empty catalogue, including its saved browser copy', async () => {
        const cache = await import('../utils/boxOfficeCache');
        cache.cacheBoxOffice([film('hindi')], 'Hindi');
        cache.cacheBoxOffice([film('tamil')], 'Tamil');
        cache.cacheBoxOffice([], 'Hindi');
        expect(cache.getCachedBoxOffice('Hindi')).toBeNull();
        expect(cache.getCachedBoxOffice('Tamil')?.[0].source.id).toBe('tamil');
        vi.resetModules();
        expect((await import('../utils/boxOfficeCache')).getCachedBoxOffice('Hindi')).toBeNull();
    });

    it('invalidates a removed film without clearing the catalogue or another detail', async () => {
        const cache = await import('../utils/boxOfficeCache');
        cache.cacheBoxOffice([film('summary')], 'Hindi');
        cache.cacheBoxOffice([film('removed')], 'Hindi', 'removed');
        cache.cacheBoxOffice([film('retained')], 'Hindi', 'retained');
        cache.cacheBoxOffice([], 'Hindi', 'removed');
        expect(cache.getCachedBoxOffice('Hindi', 'removed')).toBeNull();
        expect(cache.getCachedBoxOffice('Hindi', 'retained')?.[0].source.id).toBe('retained');
        expect(cache.getCachedBoxOffice('Hindi')?.[0].source.id).toBe('summary');
    });

    it.each([
        'broken JSON',
        JSON.stringify({ savedAt: Date.now(), movies: [{ source: { id: 'bad', verifiedTitle: 7 }, records: [] }] }),
        JSON.stringify({ savedAt: Date.now() + 86400000, movies: [film()] }),
        JSON.stringify({ savedAt: Date.now(), movies: [{ ...film(), records: [null] }] }),
    ])('ignores damaged or invalid persistent data: %s', async value => {
        localStorage.setItem('filmee_box_office_v1:Hindi', value);
        expect((await import('../utils/boxOfficeCache')).getCachedBoxOffice('Hindi')).toBeNull();
    });
});

it('collapses stored released-film advance aliases and opens their cached canonical summary',async()=>{
 vi.resetModules();localStorage.clear();const {getCachedBoxOffice}=await import('../utils/boxOfficeCache');
 const base=film('sacnilk-77777');base.source={...base.source,sourceMovieId:'77777',verifiedTitle:'Release transition fixture',canonicalUrl:'https://www.sacnilk.com/movie/Release_Transition_2026',advanceBookingUrl:'https://www.sacnilk.com/livetracker/Release_Transition_2026_Advance-Booking-Live'};
 const old={...base,source:{...base.source,id:'sacnilk-advance-legacy-fixture',sourceMovieId:null,canonicalUrl:base.source.advanceBookingUrl!,advanceOnly:false}};
 localStorage.setItem('filmee_box_office_v1:Hindi',JSON.stringify({savedAt:Date.now(),movies:[base,old]}));
 const movies=getCachedBoxOffice('Hindi');expect(movies).toHaveLength(1);expect(movies![0].source.aliasIds).toContain(old.source.id);
 expect(getCachedBoxOffice('Hindi',old.source.id)?.[0].source.id).toBe(base.source.id);
});

it('retains full cached daily rows and reports when revisiting an old alias offline',async()=>{
 vi.resetModules();localStorage.clear();let cache=await import('../utils/boxOfficeCache');
 const full=movieWithLiveHeadline();full.source.aliasIds=['legacy-advance-link'];
 full.records.push({id:'cached-daily',movieId:full.source.id,metric:'india_net',scope:'daily',language:'all',amount:59.7,importedAt:full.source.lastSuccessfulFetch} as any);
 const summary={...full,records:full.records.filter(row=>row.scope==='cumulative'||row.metric==='advance_booking_gross'),advanceReport:{...full.advanceReport!,dates:undefined,cities:undefined}};
 cache.cacheBoxOffice([summary],'All');cache.cacheBoxOffice([full],'All','legacy-advance-link');
 expect(cache.getCachedBoxOffice('All','legacy-advance-link')?.[0].records.some(row=>row.id==='cached-daily')).toBe(true);
 vi.resetModules();cache=await import('../utils/boxOfficeCache');
 const restored=cache.getCachedBoxOffice('All','legacy-advance-link')![0];
 expect(restored.records.some(row=>row.id==='cached-daily')).toBe(true);expect(restored.advanceReport?.dates).toEqual(full.advanceReport?.dates);
});
