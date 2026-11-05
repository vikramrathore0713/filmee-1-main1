import {refreshRamayanaCollections} from './ramayana-collection-store.js';
import {fetchRamayanaCollections} from './ramayana-collections.js';
import {boxOfficeToday} from '../../utils/boxOfficeRelease.js';
import {RAMAYANA_START,RAMAYANA_INTERVAL,isRamayanaIndia,ramayanaNextCheck,selectRamayanaAdvance} from '../../utils/ramayanaAdvance.js';
import {ramayanaIndia,prepareRamayanaIndia} from './ramayana-seed.js';
import {extractRamayanaAdvancePage} from './tracktollywood-extraction.js';
import {parseTrackRamayana} from './tracktollywood-ramayana.js';
import {fetchSacnilkRamayana} from './sacnilk-ramayana.js';
import {readCatalog,ingestCatalog} from './catalog-store.js';
import {diagnostic} from './source-request.js';

export async function fetchRamayanaAdvance(previous=ramayanaIndia,{fetcher=fetch,clock=()=>new Date()}={}){
 if(previous.source.releaseDate<=boxOfficeToday(clock()))return fetchRamayanaCollections(previous,{fetcher,clock});
 const at=clock().toISOString(),checked={advanceCheckAt:at,advanceNextCheckAt:ramayanaNextCheck(Date.parse(at))};
 const deadline=AbortSignal.timeout(35000);
 // Independent bounded reads: a failed provider must not prevent the other
 // from supplying verified figures, nor exceed the existing refresh budget.
 const results=await Promise.allSettled([
  extractRamayanaAdvancePage(fetcher,deadline).then(html=>parseTrackRamayana(html,at,previous)),
  fetchSacnilkRamayana(previous,{fetcher,at,deadline})
 ]);
 const candidates=results.filter(result=>result.status==='fulfilled').map(result=>result.value);
 const providers=Object.fromEntries(results.map((result,index)=>[index===0?'tracktollywood':'sacnilk',result.status==='fulfilled'?{status:'validated'}:{status:'failed',...diagnostic(result.reason,'fetch')}]));
 const movie=selectRamayanaAdvance(previous,candidates);
 if(movie && candidates.length)return {...movie,source:{...movie.source,...checked,advanceCheckStatus:'validated'},refreshDiagnostics:{ramayana:{status:'validated',stage:'validate',code:null,httpStatus:null,selection:movie===previous?'retained':'updated',providers}}};
 const failure=results.find(result=>result.status==='rejected');
 const detail=failure?diagnostic(failure.reason,'fetch'):{stage:'validate',code:'source_no_comparable_advance',httpStatus:null};
 console.warn(JSON.stringify({event:'ramayana_india_advance',...detail}));
 return {...previous,source:{...previous.source,...checked,advanceCheckStatus:'failed'},advanceUnavailable:true,refreshDiagnostics:{ramayana:{status:'failed',...detail,providers}}};
}

export async function refreshRamayanaAdvance(db,{fetcher=fetch,clock=()=>new Date(),force=false,sourceReport=null}={}){
 const catalog=await readCatalog(db,'Hindi',{readOnly:true}),previous=catalog.movies.find(isRamayanaIndia) || structuredClone(ramayanaIndia),now=+clock();
 const last=Date.parse(previous.source.advanceCheckAt || '');
 if(now<RAMAYANA_START)return {status:'not_due',movie:previous,nextCheckAt:ramayanaNextCheck(now)};
 if(previous.source.releaseDate<=boxOfficeToday(clock()))return refreshRamayanaCollections(db,previous,{fetcher,clock,force,sourceReport});
 const cutoff=now-RAMAYANA_INTERVAL;
 if(!force && last>cutoff)return {status:'already_checked',movie:previous,nextCheckAt:ramayanaNextCheck(last)};
 let checked;
 await ingestCatalog(db,'Hindi',false,async(_language,known)=>{
  const current=prepareRamayanaIndia(known.find(isRamayanaIndia) || previous);
  checked=!force && Date.parse(current.source.advanceCheckAt || '')>cutoff?current:await fetchRamayanaAdvance(current,{fetcher,clock});
  return {language:'Hindi',year:2026,movies:[checked]};
 },async()=>null,{retryFailedImport:true,preserveCatalogStatus:true});
 return {status:checked.source.advanceCheckStatus==='failed'?'failed':checked.source.advanceCheckStatus==='not_published'?'coming_soon':'refreshed',movie:checked,nextCheckAt:ramayanaNextCheck(now),...(checked.source.advanceCheckStatus==='failed'?{failure:checked.refreshDiagnostics?.ramayana}:{} )};
}
