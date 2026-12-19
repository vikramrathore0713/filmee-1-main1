import {KING_LEGACY_TRACKER,KING_PIC_URL} from '../server/box-office/king-tracker.js';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {ADVANCE_BATCH_COUNT} from '../server/box-office/advance-batch.js';
import {refreshBoundary} from '../utils/refreshSchedule.js';
const languages=['Hindi','Tamil','Telugu','Kannada','Malayalam','English'];
const transient=new Set(['http_timeout','source_unavailable','source_queue_deadline','import_overlap','import_cooldown','database_import','endpoint_unavailable']);
export function workflowTiming(createdAt,startedAt=Date.now(),sourceStartedAt=startedAt,scheduled=true){
 const created=Date.parse(createdAt);if(!Number.isFinite(created))return {};
 const due=refreshBoundary(created);
 return {schedulerDelayLowerBoundMs:scheduled?created-Number(due):null,runnerQueueMs:Math.max(0,startedAt-created),setupAndDeploymentWaitMs:Math.max(0,sourceStartedAt-startedAt)};
}
export function validResult(value,mode){
 return value?.mode===mode && ['complete','partial'].includes(value.status) && Number.isInteger(value.movies) && value.movies>0 && Array.isArray(value.failures) && (value.status==='complete')===(value.failures.length===0) && (mode!=='validate' || value.importedAt===null);
}
export async function refreshLanguages({endpoint,mode='validate',fetcher=fetch,identity,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),log=console.log,random=Math.random,selected=languages,batches=1}){
 const base=new URL(endpoint);if(base.protocol!=='https:' || !base.hostname.endsWith('.vercel.app') || base.pathname!=='/api/box-office')throw new Error('Unexpected refresh endpoint');
 const results=[];let index=0;
 async function worker(){while(index<selected.length){
  const language=selected[index++],started=performance.now(),parts=[];
  for(let batch=0;batch<batches;batch++){
  let last;
  for(let attempt=1;attempt<=3;attempt++){
   let stage='authentication';
   try{
    const token=await identity();const url=new URL(base);url.searchParams.set('language',language);url.searchParams.set('mode',mode);url.searchParams.set('attempt',String(attempt));if(batches>1)url.searchParams.set('batch',String(batch));
    stage='endpoint';
    const response=await fetcher(url,{method:'POST',headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(65000)});
    let body;try{body=await response.json();}catch{body={};}
    if(!response.ok){last={language,status:'failed',stage:body.stage || stage,code:body.code || (response.status>=500?'endpoint_unavailable':'import_configuration'),httpStatus:response.status,retryAfterMs:body.retryAfterMs || null};}
    else if(!validResult(body,mode) || batches>1 && (body.batch?.index!==batch || body.batch?.total!==batches)){last={language,status:'failed',code:'invalid_endpoint_response'};}
    else last={...body,language};
   }catch(error){last={language,status:'failed',stage,code:stage==='authentication'?'import_configuration':error?.name==='TimeoutError'?'http_timeout':'endpoint_unavailable'};}
   log(JSON.stringify({...last,...(batches>1?{batch:{index:batch,total:batches}}:{}),attempt,elapsedMs:Math.round(performance.now()-started)}));
   if(last.status==='complete')break;
   const retry=last.code?transient.has(last.code):last.failures?.some(f=>transient.has(f.code) || f.failures?.some(d=>transient.has(d.code)));
   const retryAfter=Math.max(0,last.retryAfterMs || 0,...(last.failures || []).flatMap(f=>[f.retryAfterMs || 0,...(f.failures || []).map(d=>d.retryAfterMs || 0)]));
   // The authenticated endpoint permits attempts 2/3 to recover a failed
   // catalogue cooldown. Reach that recovery without waiting its full backoff.
   // Source Retry-After values and active import leases keep their normal waits.
   const recoverCooldown=mode==='import' && last.code==='import_cooldown' && last.stage==='lease';
   const requestedWait=recoverCooldown?0:retryAfter;
   if(!retry || attempt===3 || requestedWait>60000)break;
   await wait(Math.max(requestedWait,2000*2**(attempt-1)+Math.floor(random()*500)));
  }
  parts.push(last);
  }
  if(batches===1)results.push(parts[0]);
  else results.push({language,mode,status:parts.every(part=>part.status==='complete')?'complete':'partial',detailsStatus:parts.every(part=>part.detailsStatus==='complete')?'complete':'partial',movies:Math.max(...parts.map(part=>part.movies || 0)),failures:parts.flatMap((part,batch)=>part.status==='complete'?[]:(part.failures?.length?part.failures:[{stage:part.stage,code:part.code || 'invalid_endpoint_response'}]).map(failure=>({...failure,batch}))),warnings:parts.flatMap((part,batch)=>(part.warnings || []).map(warning=>({...warning,batch}))),batches:parts.length});
 }}
 // Serial languages share the upstream request budget. Each backend also paces
 // page starts; failed languages never stop later languages from being checked.
 await worker();return results;
}
export async function refreshRamayanaTarget({endpoint,mode='validate',fetcher=fetch,identity,sourceReport=null,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),log=console.log}){
 const url=new URL(endpoint);
 if(url.protocol!=='https:' || !url.hostname.endsWith('.vercel.app') || url.pathname!=='/api/box-office' || !['import','validate'].includes(mode))throw new Error('Unexpected refresh endpoint');
 url.searchParams.set('language','Hindi');url.searchParams.set('target','ramayana-inr');url.searchParams.set('mode',mode);
 for(let attempt=1;attempt<=3;attempt++){
  const token=await identity();
  const response=await fetcher(url,{method:'POST',headers:{Authorization:`Bearer ${token}`,...(sourceReport?{'Content-Type':'application/json'}:{})},...(sourceReport?{body:JSON.stringify({sourceReport})}:{}),signal:AbortSignal.timeout(65000)});
  const result=await response.json();
  const valid=response.ok && result.mode===mode && ['not_due','already_checked','coming_soon','refreshed'].includes(result.status) && result.data?.movies?.length===1 && result.data.movies[0].source.id==='sacnilk-9986';
  log(JSON.stringify({target:'ramayana-inr',attempt,status:result.status || 'failed',httpStatus:response.status,error:result.error,code:result.code,nextCheckAt:result.nextCheckAt,checkedAt:result.data?.movies?.[0]?.source.advanceCheckAt,audienceReports:result.data?.movies?.[0]?.collectionInsights?.map(i=>({date:i.date,tickets:i.tickets,shows:i.shows,occupancyPercent:i.occupancyPercent,averageTicketPrice:i.averageTicketPrice,breakdowns:i.breakdowns?.length})) || []}));
  if(valid)return result;
  // A normal hourly catalogue import can briefly own the same existing lease.
  if(!['import_overlap','import_cooldown'].includes(result.code) || attempt===3)throw new Error('Ramayana INR source check failed; saved figures preserved');
  const delay=Math.max(2000,result.retryAfterMs || 0);if(delay>120000)throw new Error('Ramayana INR import is backing off');
  await wait(Math.min(60000,delay));
 }
}
export async function fetchPublishedRamayanaReport(fetcher=fetch,now=new Date()){
 const url='https://tracktollywood.com/feed/?post_type=tt_daily_update';
 const response=await fetcher(url,{headers:{Accept:'application/rss+xml, application/xml;q=0.9','User-Agent':'FILMEE-BoxOffice/1.0 (authorized import)'},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw new Error(`Publisher RSS report HTTP ${response.status}`);
 const raw=await response.text();if(raw.length>300000)throw new Error('Publisher report too large');
 if(!raw.startsWith('<?xml')||!raw.includes('<rss version="2.0"'))throw new Error('Published Ramayana RSS report unavailable');
 // The feed has collections only. Carry the publisher's full detail page
 // through the existing authenticated bridge when Vercel cannot reach it.
 let detailHtml;
 try{
  const detail=await fetcher('https://tracktollywood.com/box-office-collection/ramayana-part-1/',{headers:{Accept:'text/html','User-Agent':'FILMEE-BoxOffice/1.0 (authorized import)'},signal:AbortSignal.timeout(20000)});
  if(detail.ok){const html=await detail.text();console.log(JSON.stringify({event:'audience_detail_fetch',httpStatus:detail.status,bytes:Buffer.byteLength(html)}));if(Buffer.byteLength(html)<=2000000)detailHtml=html;}else console.log(JSON.stringify({event:'audience_detail_fetch',httpStatus:detail.status}));
 }catch(error){console.log(JSON.stringify({event:'audience_detail_fetch',error:error.message}));}
 const dailyReports=[];
 if(!detailHtml){
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(now),day=1+Math.round((Date.parse(today)-Date.parse('2026-11-05'))/86400000);
  for(let reportDay=Math.max(1,day-6);reportDay<=day;reportDay++){
   try{
    const response=await fetcher(`https://tracktollywood.com/wp-json/wp/v2/tt_daily_update?slug=ramayana-part-1-box-office-collections-day-${reportDay}-india&context=view`,{headers:{Accept:'application/json','User-Agent':'FILMEE-BoxOffice/1.0 (authorized import)'},signal:AbortSignal.timeout(15000)});
    console.log(JSON.stringify({event:'audience_report_fetch',day:reportDay,httpStatus:response.status}));
    if(response.ok){const text=await response.text();if(Buffer.byteLength(text)<=250000)dailyReports.push({day:reportDay,data:JSON.parse(text)});}
   }catch{/* Preserve successful reports from other dates. */}
  }
 }
 return {format:'rss',body:raw,...(detailHtml?{detailHtml}:{}),...(dailyReports.length?{dailyReports}:{})};
}
async function main(){
 const mode=process.env.REFRESH_MODE || 'validate';if(!['import','validate'].includes(mode))throw new Error('Invalid refresh mode');
 const sourceStarted=Date.now(),jobStarted=Date.parse(process.env.JOB_STARTED_AT);
 console.log(JSON.stringify({event:'workflow_timing',...workflowTiming(process.env.RUN_CREATED_AT,Number.isFinite(jobStarted)?jobStarted:sourceStarted,sourceStarted,process.env.GITHUB_EVENT_NAME==='schedule')}));
 const identity=async()=>{
  const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);url.searchParams.set('audience','filmee-box-office');
  const response=await fetch(url,{headers:{Authorization:`bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}`},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error('OIDC request failed');const data=await response.json();if(typeof data.value!=='string' || data.value.split('.').length!==3)throw new Error('OIDC response invalid');
  console.log(`::add-mask::${data.value}`);return data.value;
 };
 if(process.env.REFRESH_TARGET==='king'){
  if(mode!=='import'||process.env.GITHUB_REF!=='refs/heads/main'||Date.now()>=Date.parse('2026-12-24T00:00:00+05:30'))return;
  const {execFileSync}=await import('node:child_process');
  const url='https://filmee-1-main1.vercel.app/api/box-office?target=king-seats&mode=import';
  const token=await identity();
  const days=new Set(['pic',0,1,2,'opening-gross']);
  for(const day of days){
   try{
    const page=day==='pic'?KING_PIC_URL:day==='opening-gross'?KING_LEGACY_TRACKER:'https://filmsdiscourse.com/advance-booking/'+(day?'king-day-'+day+'/':'?f=king');
    const html=execFileSync('curl',['--fail','--silent','--max-time','14','--header','Cache-Control: no-cache',page],{encoding:'utf8',maxBuffer:day==='pic'?2_000_000:600000});
    const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
     headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({day,html})});
    if(!response.ok)throw Error();
    const result=await response.json();
    console.log({day,status:result.status});
    if(!['refreshed','older'].includes(result.status))process.exitCode=1;
    if(day===0)for(const match of html.matchAll(/href="\/advance-booking\/king-day-(\d+)\/"/g)){
     if(+match[1]>=3 && +match[1]<=14)days.add(+match[1]);
    }
   }catch{console.error('Could not verify King period '+day);process.exitCode=1;}
  }
  return;
 }
 if(process.env.REFRESH_TARGET==='ramayana'){
  const sourceReport=await fetchPublishedRamayanaReport();
  const result=await refreshRamayanaTarget({endpoint:process.env.IMPORT_URL,mode,identity,sourceReport});
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,`Ramayana INR advance: ${result.status}\n\nNext scheduled check: ${result.nextCheckAt}\n`);
  return;
 }
 const results=await refreshLanguages({endpoint:process.env.IMPORT_URL,mode,identity,batches:ADVANCE_BATCH_COUNT,selected:process.env.REFRESH_LANGUAGE?[process.env.REFRESH_LANGUAGE]:languages});
 if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,`Box office ${mode}\n\n| Language | Required refresh | Report details | Failures |\n| --- | --- | --- | --- |\n${results.map(r=>`| ${r.language} | ${r.status} | ${r.detailsStatus || 'unknown'} | ${r.failures?.length ?? r.code ?? 0} |`).join('\n')}\n`);
 // Archived/optional detail warnings remain visible without failing a complete required refresh.
 const failed=results.filter(r=>r.status!=='complete');
 if(failed.length){for(const result of failed)console.error(`::error::${result.language}: ${result.status}; inspect the classified stage diagnostics above.`);process.exitCode=1;}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main();
