import {pathToFileURL} from 'node:url';

export async function waitForCollectionDeployment({repository=process.env.GITHUB_REPOSITORY,commit=process.env.GITHUB_SHA,token=process.env.GH_TOKEN,fetcher=fetch,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),attempts=30}={}){
 if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository||'')||!/^[a-f0-9]{40}$/.test(commit||'')||!token)throw new Error('Deployment gate configuration missing');
 for(let attempt=0;attempt<attempts;attempt++){
  const response=await fetcher(`https://api.github.com/repos/${repository}/commits/${commit}/status`,{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error(`Deployment status HTTP ${response.status}; no collection requested`);
  const body=await response.json(),state=body.statuses?.find(status=>typeof status.context==='string'&&status.context.startsWith('Vercel'))?.state;
  if(state==='success')return;
  if(['failure','error'].includes(state))throw new Error('Matching deployment failed; no collection requested');
  if(attempt<attempts-1)await wait(10000);
 }
 throw new Error('Matching deployment did not become ready; no collection requested');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await waitForCollectionDeployment();
