/** Shared by ingestion and presentation. Never compare bookings with earnings. */
export const collectionMetrics=['india_net','india_gross','overseas_gross','worldwide_gross'];
const stamp=row=>Date.parse(row.financialUpdatedAt || row.sourceUpdatedAt || '') || 0;
export function selectObservations(records){
 const selected=new Map();
 for(const row of records){
  if(!collectionMetrics.includes(row.metric)||!Number.isFinite(row.amount)||row.amount<0)continue;
  const key=JSON.stringify([row.metric,row.language,row.territory,row.currency,row.scope,row.collectionDate||row.reportingCutoff||row.reportingPeriod||'to-date']);
  const old=selected.get(key);
  if(!old||stamp(row)>stamp(old)||stamp(row)===stamp(old)&&row.amount>old.amount)selected.set(key,row);
 }
 return [...selected.values()];
}
export function collectionView(movie,language='all',metric='india_net'){
 const territory=metric.startsWith('india_')?'India':metric==='worldwide_gross'?'worldwide':'overseas';
 const selected=selectObservations(movie.records).filter(r=>(r.currency==null||r.currency==='INR')&&(r.territory==null||r.territory===territory)),lang=language.toLowerCase();
 const rows=selected.filter(r=>r.language===lang&&r.metric===metric&&r.scope==='daily'&&r.collectionDate).sort((a,b)=>a.collectionDate.localeCompare(b.collectionDate));
 const completed=rows.filter(r=>r.coverage!=='partial'&&r.status!=='live_estimate'&&r.status!=='early_estimate');
 const live=rows.filter(r=>!completed.includes(r));
 const cumulative=selected.filter(r=>r.language===lang&&r.metric===metric&&r.scope==='cumulative').sort((a,b)=>String(b.reportingCutoff||'').localeCompare(String(a.reportingCutoff||''))||stamp(b)-stamp(a))[0];
 const days=new Set(rows.map(r=>r.releaseDay)),last=Math.max(0,...days);
 const complete=last>0&&Array.from({length:last},(_,i)=>i+1).every(d=>days.has(d));
 const cutoff=rows.at(-1)?.collectionDate;
 // A complete day series is authoritative at its own cutoff. An explicitly
 // later cumulative report retains its own scope instead of being forced up.
 const useDaily=complete&&(!cumulative?.reportingCutoff||cumulative.reportingCutoff<cutoff||cumulative.reportingCutoff===cutoff&&stamp(cumulative)<=Math.max(0,...rows.map(stamp)));
 const amount=useDaily ? Number(rows.reduce((n,r)=>n+r.amount,0).toFixed(8)) : cumulative?.amount;
 return {rows,completed,live,amount,reportedAmount:rows.length?Number(rows.reduce((n,r)=>n+r.amount,0).toFixed(8)):undefined,cutoff:useDaily?cutoff:cumulative?.reportingCutoff,coverage:useDaily&&live.length?'partial':cumulative?.coverage||'reported',financialUpdatedAt:useDaily?rows.at(-1)?.financialUpdatedAt:cumulative?.financialUpdatedAt,complete};
}
export function collectionLanguages(movie){return [...new Set(movie.records.filter(r=>collectionMetrics.includes(r.metric)).map(r=>r.language))].sort((a,b)=>a==='all'?-1:b==='all'?1:a.localeCompare(b));}
export function annotateCollections(movie,at){
 const financial=movie.records.filter(r=>collectionMetrics.includes(r.metric));
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(at));
 // A page's creation/release date is not a financial update timestamp.
 const published=movie.source.collectionsUpdatedAt||movie.source.sourceUpdatedAt;
 const reliable=published&&published.slice(0,10)!==movie.source.releaseDate?published:null;
 return {...movie,records:movie.records.map(row=>collectionMetrics.includes(row.metric)?{...row,reportingCutoff:row.reportingCutoff||row.collectionDate||financial.filter(r=>r.scope==='daily'&&r.metric===row.metric&&r.language===row.language).map(r=>r.collectionDate).filter(Boolean).sort().at(-1)||null,financialUpdatedAt:row.financialUpdatedAt||row.sourceUpdatedAt||reliable,coverage:row.coverage||(row.status!=='final'&&(row.status==='live_estimate'||row.status==='early_estimate'||row.collectionDate>=today)?'partial':'reported')}:row)};
}
