// @vitest-environment node
import {readFileSync} from 'node:fs';
import {sortBoxOfficeMovies} from '../services/boxOfficeService';
import {describe,it,expect,vi} from 'vitest';
import {parseCatalogCards,fetchLanguageCatalog,LANGUAGES} from '../server/box-office/catalog-source.js';
import {mergeCatalog,ingestCatalog} from '../server/box-office/catalog-store.js';
import snapshot from '../server/box-office/catalog-snapshot.json' with {type:'json'};
const raw=JSON.parse(readFileSync(new URL('./fixtures/box-office/sacnilk-catalog-response.json',import.meta.url),'utf8'));
const now='2026-10-08T03:00:00Z';
describe('six-language 2026 source catalogue',()=>{
 it('verifies explicit year, source IDs and separate headline units',()=>{const rows=parseCatalogCards(raw.html,'Hindi',now);expect(rows.length).toBe(20);const pilot=rows.find(m=>m.source.verifiedTitle==='Drishyam 3: The Conclusion')!;expect(pilot).toBeTruthy();expect(pilot.records.map(r=>r.metric)).toEqual(['india_net','india_gross','worldwide_gross']);expect(rows.every(m=>m.source.releaseYear===2026&&m.records.every(r=>r.unit==='crore'&&r.language==='all'))).toBe(true);expect(pilot.records.find(r=>r.metric==='worldwide_gross')?.amount).toBe(366.5);});
 it('does not import other years or permit unsupported languages',()=>{expect(parseCatalogCards(raw.html.replaceAll('| 2026','| 2025'),'Hindi',now)).toHaveLength(0);expect(()=>parseCatalogCards(raw.html,'Marathi',now)).toThrow();});
 it('fails closed on moved columns and missing source year',()=>{expect(()=>parseCatalogCards(raw.html.replaceAll('| 2026','| unknown'),'Hindi',now)).toThrow();expect(()=>parseCatalogCards(raw.html.replaceAll('movie-card','not-a-card'),'Hindi',now)).toThrow();});
 it('uses complete pagination and rejects duplicate or incomplete responses',async()=>{const d={...raw,has_more:false,total_count:20,count:20,current_offset:0};const f=vi.fn(async()=>new Response(JSON.stringify(d)));const data=await fetchLanguageCatalog('Hindi',f);expect(data.movies).toHaveLength(20);expect(new URLSearchParams(f.mock.calls[0][1].body).get('date_range')).toBe('All Time');await expect(fetchLanguageCatalog('Hindi',async()=>new Response(JSON.stringify({...d,total_count:21})))).rejects.toThrow('Incomplete');const dupe=vi.fn(async()=>new Response(JSON.stringify({...d,total_count:40,has_more:true,next_offset:20})));await expect(fetchLanguageCatalog('Hindi',dupe)).rejects.toThrow();});
 it('updates corrections idempotently, retains missing fields and matched artwork',()=>{const seed=snapshot.catalogs.Hindi;const copy=structuredClone(seed);copy.movies[0].records[0].amount+=1;copy.movies[0].source.posterPath=null;const once=mergeCatalog(seed,copy,now);const twice=mergeCatalog(once,copy,now);expect(twice.movies.length).toBe(seed.movies.length);expect(twice.movies[0].records.length).toBe(seed.movies[0].records.length);expect(twice.movies[0].history).toEqual(once.movies[0].history);expect(twice.movies[0].source.posterPath).toBe(seed.movies[0].source.posterPath);const missing=structuredClone(copy);missing.movies[0].records=[];expect(mergeCatalog(twice,missing,now).movies[0].records).toEqual(twice.movies[0].records);});
 it('keeps every initial source page and all six languages; bounds Spark documents',()=>{expect(Object.keys(snapshot.catalogs)).toEqual(LANGUAGES);for(const c of Object.values(snapshot.catalogs)){expect(c.complete).toBe(true);expect(c.sourceRowsRead).toBe(c.sourceTotal);expect(new Set(c.movies.map(m=>m.source.id)).size).toBe(c.movies.length);expect(Buffer.byteLength(JSON.stringify(c))).toBeLessThan(750000);}for(const d of Object.values(snapshot.details))expect(Buffer.byteLength(JSON.stringify(d))).toBeLessThan(750000);});
});

it('catalogue job locks concurrent runs and retains valid data on failed fetch',async()=>{
 let data=structuredClone(snapshot.catalogs.Hindi);const ref={get:async()=>({data:()=>structuredClone(data)})};const db={doc:()=>ref,runTransaction:async(fn:any)=>fn({get:ref.get,set:(_r:any,next:any)=>{data=structuredClone(next);}})};
 const records=structuredClone(data.movies);let release:any;const pending=new Promise(r=>release=r);const fetcher=vi.fn(async()=>{await pending;throw new Error('Source markup changed');});
 const running=ingestCatalog(db,'Hindi',false,fetcher,async()=>null);const rejected=expect(running).rejects.toThrow('markup changed');await vi.waitFor(()=>expect(fetcher).toHaveBeenCalledOnce());await expect(ingestCatalog(db,'Hindi',false,fetcher,async()=>null)).rejects.toThrow('locked');release();await rejected;expect(data.movies).toEqual(records);expect(data.lastFailure.message).toBe('Source markup changed');expect(data.lastSuccessfulFetch).toBe(snapshot.catalogs.Hindi.lastSuccessfulFetch);
});

it('allows a workflow retry to recover a failed import during cooldown and clears the failure',async()=>{
 let data=structuredClone(snapshot.catalogs.Hindi);const ref={get:async()=>({data:()=>structuredClone(data)})};const db={doc:()=>ref,runTransaction:async(fn:any)=>fn({get:ref.get,set:(_r:any,next:any)=>{data=structuredClone(next);}})};
 const before=structuredClone(data.movies);const failed=vi.fn(async()=>{throw new Error('Temporary source timeout');});
 await expect(ingestCatalog(db,'Hindi',false,failed,async()=>null)).rejects.toThrow('Temporary source timeout');
 expect(data.movies).toEqual(before);expect(Date.parse(data.nextAttemptAt)).toBeGreaterThan(Date.now());
 const incoming=structuredClone(snapshot.catalogs.Hindi);incoming.movies[0].records[0].amount+=0.5;
 const recovered=vi.fn(async()=>incoming);
 await expect(ingestCatalog(db,'Hindi',false,recovered,async()=>null)).rejects.toThrow('backing off');
 expect(recovered).not.toHaveBeenCalled();
 await ingestCatalog(db,'Hindi',false,recovered,async()=>null,{retryFailedImport:true});
 expect(recovered).toHaveBeenCalledOnce();expect(data.movies[0].records[0].amount).toBe(incoming.movies[0].records[0].amount);
 expect(data.nextAttemptAt).toBeNull();expect(data.lastFailure).toBeNull();expect(data.failureCount).toBe(0);expect(data.lease).toBeNull();
});

it('never bypasses an active import lease even for an authorized retry',async()=>{
 const data={...structuredClone(snapshot.catalogs.Hindi),lease:{token:'another-run',expiresAt:Date.now()+60_000},nextAttemptAt:new Date(Date.now()+900_000).toISOString()};
 const ref={get:async()=>({data:()=>structuredClone(data)})};const db={doc:()=>ref,runTransaction:async(fn:any)=>fn({get:ref.get,set:vi.fn()})};const fetcher=vi.fn();
 await expect(ingestCatalog(db,'Hindi',false,fetcher,async()=>null,{retryFailedImport:true})).rejects.toThrow('locked');
 expect(fetcher).not.toHaveBeenCalled();
});

it('orders released films newest first, then forthcoming and unknown dates',()=>{
 const base=snapshot.catalogs.Hindi.movies[0];const film=(title:string,date:string|null)=>({...base,source:{...base.source,verifiedTitle:title,releaseDate:date}});
 const input=[film('January','2026-01-01'),film('Undated',null),film('Future','2026-12-01'),film('New','2026-10-08'),film('September','2026-09-01')];const sorted=sortBoxOfficeMovies(input as any,'2026-10-08');expect(sorted.map(m=>m.source.verifiedTitle)).toEqual(['New','September','January','Future','Undated']);expect(input[0].source.verifiedTitle).toBe('January');
});

it('keeps active advance trackers on the first page while preserving released-film order',()=>{
 const base=snapshot.catalogs.Hindi.movies[0];
 const film=(title:string,date:string)=>({...base,source:{...base.source,verifiedTitle:title,filmeeTitle:title,releaseDate:date}});
 const released=Array.from({length:40},(_,index)=>film(`Released ${index}`,'2026-09-01'));
 released.unshift(film('Latest release','2026-10-09'));
 const earlier={...film('Jailer 2','2026-10-15'),source:{...film('Jailer 2','2026-10-15').source,advanceBookingUrl:'https://www.sacnilk.com/livetracker/Jailer_2_2025_Advance-Booking-Live'}};
 const later={...film('Later advance','2026-10-22'),source:{...film('Later advance','2026-10-22').source,advanceBookingUrl:'https://www.sacnilk.com/livetracker/Later_2026_Advance-Booking-Live'}};
 const before=sortBoxOfficeMovies(released as any,'2026-10-11');
 const sorted=sortBoxOfficeMovies([...released,later,earlier] as any,'2026-10-11');
 expect(sorted.slice(0,3).map(movie=>movie.source.verifiedTitle)).toEqual(['Jailer 2','Later advance','Latest release']);
 expect(sorted.filter(movie=>!movie.source.advanceBookingUrl)).toEqual(before);
 expect(sortBoxOfficeMovies([earlier,later,...released] as any,'2026-10-16').slice(0,2).map(movie=>movie.source.verifiedTitle)).toEqual(['Later advance','Jailer 2']);
 expect(released[0].source.verifiedTitle).toBe('Latest release');
});
