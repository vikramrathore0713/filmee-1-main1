import {randomUUID,createHash} from 'node:crypto';
import {changedRecords,snapshotRecords} from './records.js';
import {sourceFailureContext} from './failure-context.js';

// Controlled codes only: never persist upstream bodies, URLs containing keys,
// Authorization headers, or arbitrary exception messages.
export function failureInfo(error){
 const raw=String(error?.reason || error?.code || '');
 const code=/^[a-z][a-z0-9_]{0,100}$/.test(raw)?raw:error?.name==='TimeoutError'||error?.name==='AbortError'?'http_timeout':'collector_failed';
 const httpStatus=error?.httpStatus || Number(code.match(/_http_(\d{3})$/)?.[1]) || null;
 const category=[401,403].includes(httpStatus)||/access_restricted/.test(code)?'access_denied'
  :httpStatus===429||/rate_limited/.test(code)?'rate_limited'
  :/configuration|credential|authorization_missing|server_.*missing|persistent_cache_missing/.test(code)?'configuration'
  :/cache_|database/.test(code)?'database'
  :/mismatch|identity|scope|abnormal|regression|decrease|invalid/.test(code)?'validation'
  :/parser|schema|unrecognized|expected_data|missing|sections_unavailable/.test(code)?'parser'
  :/timeout|queue_deadline/.test(code)?'timeout':'upstream';
 return {code,httpStatus,category,retryable:!['access_denied','rate_limited','configuration','validation','parser'].includes(category),retryAfterMs:Math.max(0,Number(error?.retryAfterMs)||0),...sourceFailureContext(error)};
}
export function nextBackoff(failure,count){
 const minimum=['access_denied','configuration','validation','parser'].includes(failure.category)?6*3600000:failure.category==='rate_limited'?3600000:30000;
 return Math.max(failure.retryAfterMs,Math.min(24*3600000,minimum*2**Math.min(count-1,5)));
}
export function jobState(record,now=Date.now()){
 if(!record)return {status:'idle',retryAfter:0};
 const active=record.status==='running' && Date.parse(record.leaseUntil)>now;
 return {status:record.status==='running'&&!active?'failed':record.status,retryAfter:Math.max(0,Math.ceil((Date.parse(active?record.leaseUntil:record.nextAllowedAt)-now)/1000))||0,
  lastAttemptAt:record.lastAttemptAt,lastSuccessAt:record.lastSuccessAt||null,sourceTimestamp:record.sourceTimestamp||null,recordsProcessed:record.recordsProcessed||0,
  failure:record.failure||null,failureCount:record.failureCount||0,retryCount:record.retryCount||0,durationMs:record.durationMs||0,
  sourceName:record.sourceName||null,outcome:record.outcome||null,recordsRetrieved:record.recordsRetrieved??null,recordsUpdated:record.recordsUpdated??null,recordsRejected:record.recordsRejected??null,sourceResponseStatus:record.sourceResponseStatus??null,
  incident:record.incident||null,sourceAgeMs:record.sourceTimestamp?Math.max(0,now-Date.parse(record.sourceTimestamp)):null};
}

// Existing catalogue imports already own a transaction-backed lease. Record
// their outcome without acquiring a second lease or changing published values.
export async function recordOutcome(db,id,{status,failures=[],sourceTimestamp=null,recordsProcessed=0,durationMs=0,retryCount=0,sourceName=id,recordsRetrieved=recordsProcessed,recordsUpdated=null,recordsRejected=failures.length?null:0,sourceResponseStatus=null,statusCounts={},attemptedAt=null}){
 const ref=db.doc(`collection_pipeline/${id}`),now=new Date().toISOString();
 return db.runTransaction(async tx=>{
  const old=(await tx.get(ref)).data()||{};
  const failure=failures[0]?failureInfo(failures[0]):null;
  const record={...old,status,outcome:status==='refreshed'?'complete':status==='partial'?'partial':'failed',sourceName,lastAttemptAt:attemptedAt||now,recordsProcessed,recordsRetrieved,recordsUpdated,recordsRejected,sourceResponseStatus,statusCounts,durationMs,retryCount,failures:failures.slice(0,30),failure,
   failureCount:failure?(old.failureCount||0)+1:0,...(status==='refreshed'?{lastSuccessAt:now,sourceTimestamp}:{}),
   incident:failure?{fingerprint:createHash('sha256').update(`${id}:${failure.code}`).digest('hex').slice(0,16),firstSeenAt:old.incident?.firstSeenAt||now,lastSeenAt:now}:null};
  tx.set(ref,record);return jobState(record);
 });
}

/** A durable per-adapter lease, incident and last-good snapshot. The snapshot
 * and success metadata commit together, and late workers cannot publish. */
export async function collectJob(db,id,collect,{clock=Date.now,validate=()=>{},publish,sourceTimestamp=value=>value.sourceTimestamp,records=value=>value.records?.length||0,cooldownMs=120000,maxFailureDelayMs=Infinity,leaseMs=55000,log=console.log,sourceName=id,responseStatus=()=>null,adapterRevision=null,transportRevision=null,repairedTransportFailures=[],validationRevision=null,repairedValidationFailures=[]}={}){
 if(!/^[a-z0-9_-]{1,120}$/.test(id))throw new Error('Invalid collector ID');
 const ref=db.doc(`collection_pipeline/${id}`),started=clock(),token=randomUUID();
 const claim=await db.runTransaction(async tx=>{
  const old=(await tx.get(ref)).data()||{};
  if(old.status==='running'&&Date.parse(old.leaseUntil)>started)return {started:false,record:old};
  const parserRepair=typeof adapterRevision==='string'&&adapterRevision.length>0&&old.adapterRevision!==adapterRevision&&old.status==='failed'&&old.failure?.category==='parser';
  const transportRepair=typeof transportRevision==='string'&&transportRevision.length>0&&old.transportRevision!==transportRevision&&old.status==='failed'&&repairedTransportFailures.includes(old.failure?.code);
  const validationRepair=typeof validationRevision==='string'&&validationRevision.length>0&&old.validationRevision!==validationRevision&&old.status==='failed'&&old.failure?.category==='validation'&&repairedValidationFailures.includes(old.failure?.code);
  if(Date.parse(old.nextAllowedAt)>started&&!parserRepair&&!transportRepair&&!validationRepair)return {started:false,record:old,cooldown:true};
  const next={...old,...(validationRevision?{validationRevision}:{}),...(adapterRevision?{adapterRevision}:{}),...(transportRevision?{transportRevision}:{}),status:'running',token,lastAttemptAt:new Date(started).toISOString(),leaseUntil:new Date(started+leaseMs).toISOString()};
  tx.set(ref,next);return {started:true};
 });
 if(!claim.started)return {...jobState(claim.record,clock()),status:claim.cooldown?'cooldown':'running',snapshot:claim.record.snapshot||null,attempted:false};
 let retryCount=0;
 try{
  const value=await collect({retry:()=>{retryCount++;}});validate(value);
  const timestamp=sourceTimestamp(value);
  if(!Number.isFinite(Date.parse(timestamp))||Date.parse(timestamp)>clock()+300000)throw {code:'source_timestamp_invalid'};
  const record=await db.runTransaction(async tx=>{
   const old=(await tx.get(ref)).data();if(old?.token!==token||Date.parse(old.leaseUntil)<=clock())throw {code:'collector_lease_lost'};
   if(old.sourceTimestamp && Date.parse(timestamp)<Date.parse(old.sourceTimestamp))throw {code:'source_timestamp_regression'};
   // publish may read other documents before queuing its atomic writes.
   if(publish)await publish(tx,value,old.snapshot);
   const next={...old,status:'refreshed',outcome:'complete',sourceName,snapshot:value,lastSuccessAt:new Date(clock()).toISOString(),sourceTimestamp:timestamp,recordsProcessed:records(value),recordsRetrieved:records(value),recordsUpdated:changedRecords(snapshotRecords(value),snapshotRecords(old.snapshot)),recordsRejected:0,sourceResponseStatus:responseStatus(),failure:null,failureCount:0,retryCount,durationMs:clock()-started,leaseUntil:null,token:null,nextAllowedAt:new Date(clock()+cooldownMs).toISOString(),incident:null};
   tx.set(ref,next);return next;
  });
  log(JSON.stringify({event:'collection_completed',pipeline:id,...jobState(record,clock())}));
  return {...jobState(record,clock()),snapshot:value,attempted:true};
 }catch(error){
  const failure=failureInfo(error);
  const record=await db.runTransaction(async tx=>{
   const old=(await tx.get(ref)).data()||{};if(old.token!==token)return old;
   const count=(old.failureCount||0)+1;
   const fingerprint=createHash('sha256').update(`${id}:${failure.category}:${failure.code}`).digest('hex').slice(0,16);
   const incident=old.incident?.fingerprint===fingerprint?old.incident:{fingerprint,firstSeenAt:new Date(clock()).toISOString()};
   const next={...old,status:'failed',outcome:'failed',sourceName,failure,failureCount:count,recordsProcessed:0,recordsRetrieved:0,recordsUpdated:0,recordsRejected:null,sourceResponseStatus:responseStatus()??failure.httpStatus,retryCount,durationMs:clock()-started,leaseUntil:null,token:null,nextAllowedAt:new Date(clock()+Math.max(failure.retryAfterMs,Math.min(maxFailureDelayMs,nextBackoff(failure,count)))).toISOString(),incident:{...incident,lastSeenAt:new Date(clock()).toISOString()}};
   tx.set(ref,next);return next;
  });
  log(JSON.stringify({event:'collection_failed',pipeline:id,...jobState(record,clock())}));
  return {...jobState(record,clock()),snapshot:record.snapshot||null,attempted:true};
 }
}
