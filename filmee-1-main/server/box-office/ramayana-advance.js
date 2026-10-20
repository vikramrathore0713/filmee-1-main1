import {RAMAYANA_START,RAMAYANA_INDIA_ADVANCE_URL,isRamayanaIndia,ramayanaNextCheck} from '../../utils/ramayanaAdvance.js';
import {ramayanaIndia,prepareRamayanaIndia} from './ramayana-seed.js';
import {extractRamayanaAdvancePage} from './tracktollywood-extraction.js';
import {parseTrackRamayana} from './tracktollywood-ramayana.js';
import {readCatalog,ingestCatalog} from './catalog-store.js';
import {diagnostic} from './source-request.js';
import {refreshBoundary} from '../../utils/refreshSchedule.js';

export async function fetchRamayanaAdvance(previous=ramayanaIndia,{fetcher=fetch,clock=()=>new Date()}={}){
 const at=clock().toISOString(),checked={advanceCheckAt:at,advanceNextCheckAt:ramayanaNextCheck(Date.parse(at))};
 try{
  const html=await extractRamayanaAdvancePage(fetcher,AbortSignal.timeout(35000));
  const movie=parseTrackRamayana(html,at,previous);
  return {...movie,source:{...movie.source,...checked,advanceCheckStatus:'validated'},refreshDiagnostics:{ramayana:{status:'validated',stage:'validate',code:null,httpStatus:null}}};
 }catch(error){
  console.warn(JSON.stringify({event:'ramayana_india_advance',...diagnostic(error,'fetch')}));
  return {...previous,source:{...previous.source,...checked,advanceCheckStatus:'failed'},advanceUnavailable:true,refreshDiagnostics:{ramayana:{status:'failed',...diagnostic(error,'fetch')}}};
 }
}

export async function refreshRamayanaAdvance(db,{fetcher=fetch,clock=()=>new Date(),force=false}={}){
 const catalog=await readCatalog(db,'Hindi',{readOnly:true}),previous=catalog.movies.find(isRamayanaIndia) || structuredClone(ramayanaIndia),now=+clock();
 const last=Date.parse(previous.source.advanceCheckAt || '');
 if(now<RAMAYANA_START)return {status:'not_due',movie:previous,nextCheckAt:ramayanaNextCheck(now)};
 const slot=+refreshBoundary(now);
 if(!force && last>=slot)return {status:'already_checked',movie:previous,nextCheckAt:ramayanaNextCheck(now)};
 let checked;
 await ingestCatalog(db,'Hindi',false,async(_language,known)=>{
  const current=prepareRamayanaIndia(known.find(isRamayanaIndia) || previous);
  checked=!force && Date.parse(current.source.advanceCheckAt || '')>=slot?current:await fetchRamayanaAdvance(current,{fetcher,clock});
  return {language:'Hindi',year:2026,movies:[checked]};
 },async()=>null,{retryFailedImport:true,preserveCatalogStatus:true});
 return {status:checked.source.advanceCheckStatus==='failed'?'failed':checked.source.advanceCheckStatus==='not_published'?'coming_soon':'refreshed',movie:checked,nextCheckAt:ramayanaNextCheck(now),...(checked.source.advanceCheckStatus==='failed'?{failure:checked.refreshDiagnostics?.ramayana}:{} )};
}
