import {spawn} from 'node:child_process';
import {mkdir,writeFile,appendFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

export function incidentKey(pipeline,codes){return createHash('sha256').update(`${pipeline}:${[...new Set(codes)].sort().join(',')}`).digest('hex').slice(0,16);}
/** One issue per pipeline. An unchanged incident is never commented on again.
 * No email or third-party notification service is needed. */
export async function reportIncident(pipeline,result,{fetcher=fetch,token=process.env.GH_TOKEN,repository=process.env.GITHUB_REPOSITORY}={}){
 if(!token||!repository)return;
 const title=`[Collection health] ${pipeline}`;
 const api=async(path,options={})=>{
  const response=await fetcher(`https://api.github.com/repos/${repository}/${path}`,{...options,headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','Content-Type':'application/json'},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error(`Incident API HTTP ${response.status}`);return response.status===204?null:response.json();
 };
 const issues=await api('issues?state=open&per_page=100');const issue=issues.find(item=>!item.pull_request&&item.title===title);
 if(result.status==='healthy'){if(issue)await api(`issues/${issue.number}`,{method:'PATCH',body:JSON.stringify({state:'closed',state_reason:'completed'})});return;}
 const fingerprint=incidentKey(pipeline,result.codes);
 if(issue?.body?.includes(`incident:${fingerprint}`))return;
 const body=`Collection status: **${result.status}**. Saved figures are retained; this is not a successful source refresh.\n\nFailure codes: ${result.codes.join(', ')||'collector_process_failed'}\n\n[Execution evidence](${result.runUrl})\n\nInspect the collection report artifact and private pipeline health before retrying. Blocked, unauthorized, invalid-source and rate-limited requests require provider/configuration resolution, not repeated retries.\n\n<!-- incident:${fingerprint} -->`;
 await api(issue?`issues/${issue.number}`:'issues',{method:issue?'PATCH':'POST',body:JSON.stringify({title,body})});
}
async function main(){
 const [pipeline,command,...args]=process.argv.slice(2);if(!/^[a-z0-9_-]+$/.test(pipeline||'')||!command)throw new Error('Expected pipeline and collector command');
 const started=Date.now();let output='';
 const code=await new Promise((resolve,reject)=>{
  const child=spawn(command,args,{env:process.env,stdio:['ignore','pipe','pipe']});
  const consume=chunk=>{const raw=String(chunk);process.stdout.write(raw);output=(output+raw).slice(-2_000_000);};
  child.stdout.on('data',consume);child.stderr.on('data',consume);child.on('error',reject);child.on('exit',code=>resolve(code??1));
 });
 // Only controlled failure codes are included in the persistent report.
 const codes=[...new Set([...output.matchAll(/"(?:code|reason)"\s*:\s*"([a-z][a-z0-9_]{0,100})"/g)].map(m=>m[1]))].sort();
 const result={pipeline,status:code===0?'healthy':codes.length&&code<128?'degraded':'failed',collectorExitCode:code,codes,durationMs:Date.now()-started,completedAt:new Date().toISOString(),runUrl:`https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`};
 if(process.env.GITHUB_OUTPUT)await appendFile(process.env.GITHUB_OUTPUT,`health=${result.status}\n`);
 await mkdir('collection-results',{recursive:true});await writeFile(`collection-results/${pipeline}.json`,JSON.stringify(result,null,2));
 if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,`\n### ${pipeline}: ${result.status}\n\nCollector exit: ${code}; duration: ${result.durationMs}ms. Codes: ${codes.join(', ')||'none'}.\n\n${code===0?'See collector diagnostics for check versus source observation timestamps.':'Last verified figures remain available. This workflow executed, but the source did not fully refresh.'}\n`);
 // The preview can never create/close production incident issues.
 if(process.env.GITHUB_REF==='refs/heads/main')await reportIncident(pipeline,result);
 // Scheduled source degradation is reported by a deduplicated open incident
 // and the report, rather than generating identical failure emails each run.
 // Manual/preview runs keep strict exit status; crashes/monitor failures throw.
 if(code!==0 && (result.status==='failed'||process.env.GITHUB_EVENT_NAME!=='schedule'))process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
