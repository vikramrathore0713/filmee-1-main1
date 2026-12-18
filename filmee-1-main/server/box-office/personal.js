import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {collectionView,collectionLanguages} from '../../utils/collectionModel.js';
import {isKingIndia} from '../../utils/kingAdvance.js';
import {validVisit,visit,syncMs} from '../../shared/personalVisit.js';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('base64url');
// Preview and production can use the same Firebase project. Isolate both proofs and records.
const environment=()=>process.env.VERCEL_ENV==='production'?'production':'preview';
function signingKey(){
  if(process.env.PERSONAL_TRACKER_DISABLED==='1')return null;
  const secret=process.env.PERSONAL_TRACKER_SECRET || process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  return secret?.length>=32 ? createHmac('sha256',secret).update('filmee:visit:v1:'+environment()).digest() : null;
}
const sign=(snapshot,key)=>createHmac('sha256',key).update(JSON.stringify(snapshot)).digest('base64url');
const languages=rows=>[...new Set(['all',...(rows||[]).map(r=>r.language).filter(Boolean)])];

// Build proofs only on detail responses, before public source redaction.
// Never pass private source metadata or credentials to the browser.
export function personalReports(movie, detail){
  if(!detail)return {};
  try{
    const key=signingKey();
    if(!key)return {};
    const {source,advanceReport:report,overseasAdvance:abroad,records=[]}=movie;
    const reports=[];
    function add(kind,market,language,period,excluded,currency,definition,stamp,values){
      const at=Date.parse(stamp);
      if(!Number.isFinite(at)||!values.some(n=>n!=null)||values.some(n=>n!=null&&(!Number.isFinite(n)||n<0)))return;
      const slot=JSON.stringify([source.id,kind,market,language,period,excluded]);
      const scope=digest([slot,source.sourceName,source.releaseDate,currency,definition]);
      const payload={slot,scope,at,values:values.map(n=>n??null),currency};
      reports.push({...payload,proof:sign(payload,key)});
    }
    if(abroad){
      for(const r of abroad.regions){
        add('overseas',r.id,'all','all',false,r.currency,
          [abroad.sourceUrl,r.scope,r.partial,r.countLabel,r.datesScope,abroad.detailScope,
           (r.dates||abroad.dates||[]).map(d=>d.label).sort()],
          abroad.fetchedAt,[r.estimatedGross,r.tickets,r.shows]);
      }
    }
    if(isKingIndia(movie)&&report){
      const s=report.summary, sold=report.indiaWithoutBlocked;
      add('advance','india','all','opening',false,'INR',[report.sourceUrl,report.showDate,'inclusive'],
        report.dataAsOf,[s.gross.value,s.tickets.value,s.shows]);
      if(sold&&sold.showDate===report.showDate)add('advance','india','all','opening',true,'INR',
        ['india-sold-v1',sold.showDate],sold.dataAsOf,[sold.gross,sold.tickets,sold.shows]);
    }else{
      const live=movie.advanceHeadline;
      const newer=live && Date.parse(live.dataAsOf)>(Date.parse(report?.dataAsOf||report?.updatedAt)||0);
      for(const row of [newer?live:report,...(movie.advanceDayReports||[])].filter(Boolean)){
        const dates=(row.dates||[]).map(d=>d.showDate||d.label).sort();
        for(const lang of languages([...(row.languageTotals||[]),...(row.formats||[])])){
          const formats=(row.formats||[]).filter(f=>f.language===lang);
          const found=row.languageTotals?.find(f=>f.language===lang);
          const summary=lang==='all'||(row===live&&found&&source.availableLanguages?.length===1&&source.availableLanguages[0].toLowerCase()===lang&&row.languageTotals.length===1)?row.summary:found;
          for(const excluded of row.blockedSeatAdjustments===false?[false]:[false,true]){
            const field=excluded?'withoutBlocked':'value';
            function metric(k){
              const read=r=>k==='shows'?r?.shows:r?.[k]?.[field];
              return read(summary)??(formats.length&&formats.every(f=>read(f)!=null)?Number(formats.reduce((sum,f)=>sum+read(f),0).toFixed(8)):null);
            }
            const gross=metric('gross'),tickets=metric('tickets');
            if(gross==null&&tickets==null)continue;
            add('advance','india',lang,row.showDate||'all',excluded,'INR',
              [row.sourceUrl||source.advanceBookingUrl,row.period,dates,row.dateCount??dates.length,row.blockedSeatAdjustments],
              row.dataAsOf||row.updatedAt,[gross,tickets,metric('shows')]);
          }
        }
      }
      if(!newer&&!report){
        const daily=records.filter(r=>r.metric==='advance_booking_gross'&&r.scope==='daily'&&r.collectionDate);
        const dates=[...new Set(daily.map(r=>r.collectionDate))].sort();
        const rows=dates.flatMap(date=>{
          const list=daily.filter(r=>r.collectionDate===date),all=list.find(r=>r.language==='all');
          return all?[all]:list;
        });
        if(rows.length&&rows.every(r=>!r.currency||r.currency==='INR'))add('advance','india','all','all',false,'INR',
          rows.map(r=>[r.sourceUrl,r.language,r.collectionDate]),source.sourceUpdatedAt,
          ['amount','tickets','shows'].map(k=>rows.every(r=>r[k]!=null)?rows.reduce((s,r)=>s+r[k],0):null));
      }
    }
    for(const lang of collectionLanguages(movie)){
      const fields=['india_gross','india_net','worldwide_gross'];
      const views=fields.map(k=>collectionView(movie,k==='worldwide_gross'?'all':lang,k));
      const identity=records.filter(r=>fields.includes(r.metric)&&r.language===(r.metric==='worldwide_gross'?'all':lang))
        .map(r=>JSON.stringify([r.metric,r.territory,r.currency,r.scope,r.sourceUrl,r.reportingPeriod,r.collectionDate,r.reportingCutoff])).sort();
      add('collections','india',lang,'cumulative',false,'INR',[source.collectionSourceUrl,identity,views.map(v=>v.cutoff)],
        source.collectionsUpdatedAt||source.sourceUpdatedAt||source.lastSuccessfulFetch,views.map(v=>v.amount));
    }
    return reports.length?{personalReports:reports}:{};
  }catch{return {};}
}

export function verified(snapshot,key){
  if(!snapshot||typeof snapshot.proof!=='string')return false;
  const {proof,...payload}=snapshot;
  const expected=Buffer.from(sign(payload,key)),actual=Buffer.from(proof);
  return actual.length===expected.length&&timingSafeEqual(actual,expected);
}

export async function syncVisit(req,res,database,verify){
  res.setHeader('Cache-Control','private, no-store');
  const key=signingKey();
  if(!key||req.method!=='POST')return res.status(404).end();
  const token=req.headers?.authorization?.match(/^Bearer (\S{1,16000})$/)?.[1];
  if(!token)return res.status(401).end();
  const {current,anonymous}=req.body||{};
  const now=Date.now();
  if(JSON.stringify(req.body||{}).length>8192||!verified(current,key)||current.at>now+300000)return res.status(400).end();
  try{
    const db=database();
    const identity=await verify(token).catch(()=>null);
    if(!identity?.uid)return res.status(401).end();
    const user=db.collection('users').doc(identity.uid);
    const ref=user.collection('personal_visits').doc(digest([environment(),current.slot]));
    const transfer=validVisit(anonymous,now)&&anonymous.latest.slot===current.slot&&
      verified(anonymous.latest,key)&&(!anonymous.previous||verified(anonymous.previous,key));
    const result=await db.runTransaction(async tx=>{
      const [profile,deleting,record]=await tx.getAll(user,db.collection('account_deletions').doc(identity.uid),ref);
      const p=profile.data();
      if(!p||deleting.exists||p.accountDeletionPending||p.isSuspended||(p.requiresEmailVerification!==false&&!identity.email_verified))return false;
      const old=record.data();
      // A verified account record always takes priority. Never persist arbitrary client fields.
      const seed=transfer&&!old?{latest:anonymous.latest,previous:anonymous.previous||null,
        started:anonymous.started,seen:anonymous.seen,lastVisit:anonymous.lastVisit??null,restarted:false}:old;
      const next=visit(seed,current,now);
      if(next&&(!old||next.started!==old.started||now-old.seen>=syncMs))tx.set(ref,next);
      return next;
    });
    if(result===false)return res.status(403).end();
    return res.status(200).json({visit:result});
  }catch{return res.status(503).end();}
}
