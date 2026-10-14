/** Bound complete source reads, including response bodies and their retries. */
export function createSourceQueue(limit=8) {
 let active=0;const waiting=[];
 const drain=()=>{
  while(active<limit && waiting.length){
   const job=waiting.shift();job.signal?.removeEventListener('abort',job.cancel);
   if(job.signal?.aborted){job.reject(job.signal.reason);continue;}
   active++;
   Promise.resolve().then(job.task).then(job.resolve,job.reject).finally(()=>{active--;drain();});
  }
 };
 return (task,signal,priority=false)=>new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(signal.reason);return;}
  const job={task,signal,resolve,reject,cancel:()=>{
   const index=waiting.indexOf(job);if(index>=0){waiting.splice(index,1);reject(signal.reason);}
  }};
  signal?.addEventListener('abort',job.cancel,{once:true});if(priority)waiting.unshift(job);else waiting.push(job);drain();
 });
}
