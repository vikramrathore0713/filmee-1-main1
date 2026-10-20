/** Reuse only a latest successful, full core PR verification of the exact merge
 * parent. The caller must also prove its entire Git tree equals that parent. */
export async function verifiedBrowserRun({repository,sha,tree,token,fetcher=fetch}={}){
 if(!token||!/^[a-f0-9]{40}$/.test(tree||'')||!/^[\w.-]+\/[\w.-]+$/.test(repository||'')||!/^[a-f0-9]{40}$/.test(sha||''))return null;
 const api=async path=>{
  const response=await fetcher(`https://api.github.com/repos/${repository}/${path}`,{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error('Coverage evidence unavailable');return response.json();
 };
 try{
  const data=await api(`actions/workflows/filmee-predict-checks.yml/runs?head_sha=${sha}&event=pull_request&per_page=5`);
  const run=data.workflow_runs?.find(run=>run.head_sha===sha&&run.event==='pull_request');
  // Never select an older green run over a newer failed/incomplete execution.
  if(!run||run.status!=='completed'||run.conclusion!=='success'||run.head_repository?.full_name!==repository||!Number.isSafeInteger(run.id)||run.id<=0)return null;
  const jobs=await api(`actions/runs/${run.id}/jobs?filter=latest&per_page=100`);
  const gate=jobs.jobs?.find(job=>job.name==='verify'&&job.conclusion==='success');
  if(!gate?.steps?.some(step=>step.name===`Verified full core browser coverage: ${tree}`&&step.conclusion==='success'))return null;
  return `https://github.com/${repository}/actions/runs/${run.id}`;
 }catch{return null;}
}
