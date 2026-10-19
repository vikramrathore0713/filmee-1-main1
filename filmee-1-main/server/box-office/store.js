import { randomUUID } from 'node:crypto';
import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
export function database() {
  const raw=process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if(!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not configured');
  const account=JSON.parse(raw);
  if(account.project_id!=='filmee-1-61498837-5c8e4') throw new Error('Firebase credential project does not match FILMEE');
  if(!getApps().length) initializeApp({projectId:account.project_id,credential:cert(account)});
  return getFirestore();
}
export function applyImport(previous, incoming, now) {
  const ids=new Set();
  for(const row of incoming.records){
    if(typeof row.id!=='string' || ids.has(row.id) || !Number.isFinite(row.amount) || row.amount<0)throw new Error('Invalid or duplicate collection record');
    if(row.movieId!=null && incoming.source?.id && row.movieId!==incoming.source.id)throw new Error('Collection movie identity mismatch');
    if(row.currency!=null && row.currency!=='INR' || row.unit!=null && row.unit!=='crore')throw new Error('Collection currency or unit mismatch');
    if(row.collectionDate!=null && (!/^\d{4}-\d{2}-\d{2}$/.test(row.collectionDate)||new Date(row.collectionDate).toISOString().slice(0,10)!==row.collectionDate))throw new Error('Collection reporting date invalid');
    for(const key of ['tickets','shows'])if(row[key]!=null && (!Number.isSafeInteger(row[key])||row[key]<0))throw new Error('Collection count invalid');
    ids.add(row.id);
  }
  const before=new Map((previous?.records || []).map(r=>[r.id,r]));
  const changes=[];
  for(const r of incoming.records) {
    const old=before.get(r.id);
    const fields=['amount','status','occupancyPercent','tickets','shows'];
    const changedFields=Object.fromEntries(fields.filter(k=>(old?.[k] ?? null)!==(r[k] ?? null)).map(k=>[k,{before:old?.[k] ?? null,after:r[k] ?? null}]));
    if(!old || Object.keys(changedFields).length) changes.push({id:r.id,oldAmount:old?.amount ?? null,newAmount:r.amount,changedFields,changedAt:now,sourceUrl:r.sourceUrl});
  }
  // A temporarily missing field is not a zero or a deletion of its last valid value.
  const merged=new Map(before); for(const r of incoming.records) merged.set(r.id,r);
  return {...previous,...incoming,records:[...merged.values()],lastCheckedAt:now,lastFailure:null,failureCount:0,nextAttemptAt:null,history:[...(previous?.history || []),...changes].slice(-50),lease:null};
}
export function failureState(previous, now, message) {
  const count=(previous.failureCount || 0)+1;
  return {...previous,lastCheckedAt:now,lastFailure:{at:now,message},failureCount:count,nextAttemptAt:new Date(Date.parse(now)+Math.min(3600000,900000*2**(count-1))).toISOString(),lease:null};
}
export async function ingest(db, fetcher, matchMovie) {
  const ref=db.doc('box_office/pilot'); const token=randomUUID(); const now=new Date().toISOString();
  await db.runTransaction(async tx=>{
    const old=(await tx.get(ref)).data() || {};
    if(old.lease?.expiresAt>Date.now() || (old.nextAttemptAt && old.nextAttemptAt>now)) throw new Error('Import locked or backing off');
    tx.set(ref,{...old,lease:{token,expiresAt:Date.now()+120000}});
  });
  try {
    const incoming=await fetcher(); const match=await matchMovie(incoming.source);
    incoming.source={...incoming.source,...match};
    await db.runTransaction(async tx=>{const old=(await tx.get(ref)).data();if(old?.lease?.token!==token) throw new Error('Lease lost');tx.set(ref,applyImport(old,incoming,new Date().toISOString()));});
    return incoming;
  } catch(e) {
    await db.runTransaction(async tx=>{const old=(await tx.get(ref)).data();if(old?.lease?.token===token) tx.set(ref,failureState(old,new Date().toISOString(),String(e.message).slice(0,200)));});
    throw e;
  }
}
