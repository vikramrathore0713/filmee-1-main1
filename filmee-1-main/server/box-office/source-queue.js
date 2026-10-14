/** Bound complete source reads, including response bodies and their retries. */
export function createSourceQueue(limit=8,{spacingMs=0}={}) {
 let active=0,nextStart=0,timer=null;const waiting=[];
 const expired=signal=>Object.assign(new Error(signal.reason?.message || 'Source queue deadline exceeded'),{code:'source_queue_deadline',stage:'queue'});
 const drain=()=>{
  while(active<limit && waiting.length){
   const delay=nextStart-performance.now();
   if(spacingMs && delay>0){if(!timer)timer=setTimeout(()=>{timer=null;drain();},delay);return;}
   const job=waiting.shift();job.signal?.removeEventListener('abort',job.cancel);
   if(job.signal?.aborted){job.reject(expired(job.signal));continue;}
   active++;
   nextStart=performance.now()+spacingMs;
   Promise.resolve().then(job.task).catch(error=>{
    if(error?.httpStatus===429)nextStart=Math.max(nextStart,performance.now()+(error.retryAfterMs || 10000));
    throw error;
   }).then(job.resolve,job.reject).finally(()=>{active--;drain();});
  }
 };
 return (task,signal,priority=false)=>new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(expired(signal));return;}
  const job={task,signal,resolve,reject,cancel:()=>{
   const index=waiting.indexOf(job);if(index>=0){waiting.splice(index,1);reject(expired(signal));if(!waiting.length && timer){clearTimeout(timer);timer=null;}}
  }};
  signal?.addEventListener('abort',job.cancel,{once:true});if(priority)waiting.unshift(job);else waiting.push(job);drain();
 });
}
