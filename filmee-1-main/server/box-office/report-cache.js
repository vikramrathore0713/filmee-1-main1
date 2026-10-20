/** Only fully validated reports enter this bounded, per-process source cache. */
export function createReportCache({clock=Date.now,ttlMs=5*60_000,maxBytes=8_000_000}={}){
 const entries=new Map(),failures=new Map();let bytes=0;
 const key=(url,source)=>source?.verifiedTitle && source?.releaseDate?`${url}\n${source.verifiedTitle}\n${source.releaseDate}`:null;
 const remove=id=>{const entry=entries.get(id);if(entry){bytes-=entry.bytes;entries.delete(id);}};
 return {
  failure(url,source){const id=key(url,source),entry=failures.get(id);if(!entry)return null;if(entry.expires<=clock()){failures.delete(id);return null;}return Object.assign(new Error('Source validation failed in this refresh'),entry.failure);},
  reject(url,source,error,reportLinks=[]){const id=key(url,source);if(!id)return;if(failures.size>=500)failures.delete(failures.keys().next().value);failures.set(id,{failure:{code:error.code||'parser_changed',stage:error.stage||'parse',reportLinks:reportLinks.slice(0,30)},expires:clock()+ttlMs});},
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
