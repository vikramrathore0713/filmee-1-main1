/** Only fully validated reports enter this bounded, per-process source cache. */
export function createReportCache({clock=Date.now,ttlMs=5*60_000,maxBytes=8_000_000}={}){
 const entries=new Map();let bytes=0;
 const key=(url,source)=>source?.verifiedTitle && source?.releaseDate?`${url}\n${source.verifiedTitle}\n${source.releaseDate}`:null;
 const remove=id=>{const entry=entries.get(id);if(entry){bytes-=entry.bytes;entries.delete(id);}};
 return {
  get(url,source){const id=key(url,source),entry=entries.get(id);if(!entry)return null;if(entry.expires<=clock()){remove(id);return null;}return structuredClone(entry.report);},
  put(url,source,report){
   const id=key(url,source),observed=Date.parse(report?.importedAt);
   if(!id || report?.sourceUrl!==url || report.missingSections?.length || !Number.isFinite(observed) || clock()-observed>=ttlMs || observed>clock()+60000)return;
   const size=Buffer.byteLength(JSON.stringify(report));if(size>maxBytes)return;
   remove(id);while(bytes+size>maxBytes && entries.size)remove(entries.keys().next().value);
   entries.set(id,{report:structuredClone(report),bytes:size,expires:observed+ttlMs});bytes+=size;
  },
 };
}
