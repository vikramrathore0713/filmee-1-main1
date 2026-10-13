/** Public reads only retrieve prepared data. They never start a source import. */
export function createStoredReader(load,fallback,{clock=Date.now,timeoutMs=2500,ttlMs=60_000,maxEntries=64}={}) {
 const entries=new Map();
 const delayed=data=>data?.movies ? {...data,movies:data.movies.map(movie=>({...movie,stale:true}))} : data ? {...data,stale:true} : data;
 async function read(key,{fresh=false}={}) {
  const before=entries.get(key);
  if(!fresh && before?.until>clock())return before.data;
  let timer;
  try {
   const data=await Promise.race([
    load(key),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Stored read timed out')),timeoutMs);}),
   ]);
   entries.delete(key);entries.set(key,{data,until:clock()+ttlMs});
   while(entries.size>maxEntries)entries.delete(entries.keys().next().value);
   return data;
  }catch(error){
   console.warn('Prepared box office read delayed:',error.code || 'unavailable');
   const data=delayed(before ? before.data : await fallback(key));
   entries.set(key,{data,until:clock()+Math.min(ttlMs,15_000)});
   return data;
  }finally{clearTimeout(timer);}
 }
 read.clear=()=>entries.clear();
 return read;
}
