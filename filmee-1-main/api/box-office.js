import { timingSafeEqual } from 'node:crypto';
import snapshot from '../server/box-office/pilot-snapshot.json' with { type: 'json' };
import { database, ingest } from '../server/box-office/store.js';
import { fetchPilot } from '../server/box-office/sacnilk.js';
import { verifyGitHubToken } from '../server/box-office/github-auth.js';
import { matchMovie } from '../server/box-office/match.js';
export const config={maxDuration:60};
let lastGood=snapshot;
async function authorized(req) {
 const expected=process.env.BOX_OFFICE_INGEST_SECRET || '';
 const actual=(req.headers?.authorization || '').replace(/^Bearer /,'');
 const a=Buffer.from(actual),b=Buffer.from(expected);
 if(expected.length>=32 && a.length===b.length && timingSafeEqual(a,b)) return {event_name:'manual'};
 return await verifyGitHubToken(actual);
}
export default async function handler(req,res) {
 if(req.method==='POST') {
  res.setHeader('Cache-Control','no-store');
  const identity=await authorized(req);
  if(!identity) return res.status(401).json({error:'Unauthorized'});
  try {const result=await ingest(database(),async()=>{const incoming=await fetchPilot();if(identity.event_name==='schedule') incoming.lastScheduledImportAt=incoming.source.lastSuccessfulFetch;return incoming;},matchMovie);return res.status(200).json({importedAt:result.source.lastSuccessfulFetch,records:result.records.length});}
  catch(e) {console.error('Box office import failed:',e.message);return res.status(503).json({error:'Import unavailable; stored collections preserved.'});}
 }
 if(req.method!=='GET') {res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed'});}
 let data=lastGood;let storage='verified-snapshot';let unavailable=false;
 if(process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
  try {
    const db=database(),ref=db.doc('box_office/pilot');
    let stored=(await ref.get()).data();
    // One-time migration of the verified initial import. This cannot ingest
    // client data or overwrite an existing successful import.
    if(!stored?.source && snapshot?.source) stored=await db.runTransaction(async tx=>{
      const current=(await tx.get(ref)).data();
      if(current?.source || current?.lease) return current;
      tx.set(ref,snapshot);return snapshot;
    });
    if(stored?.source){data=stored;lastGood=stored;storage='firestore';}
  }
  catch {unavailable=true;}
 }
 res.setHeader('Cache-Control','public, s-maxage=120, stale-while-revalidate=900');
 // Internal diagnostics, leases and history are never sent to clients.
 return res.status(200).json({movies:data?.source ? [{source:data.source,records:data.records,lastCheckedAt:data.lastCheckedAt,stale:unavailable || !!data.lastFailure,storage,refreshStatus:data.lastScheduledImportAt ? 'hourly' : 'pending'}] : [],refreshConfigured:!!data.lastScheduledImportAt});
}
