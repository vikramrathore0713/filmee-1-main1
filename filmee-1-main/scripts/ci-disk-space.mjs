import {existsSync,statfsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const GiB=1024**3;
const unusedToolchains=['/opt/hostedtoolcache/CodeQL','/usr/share/dotnet','/usr/local/lib/android'];
const diskCapacity=workspace=>{const info=statfsSync(workspace);return {free:info.bavail*info.bsize,freeInodes:info.ffree};};

/** Only disposable hosted browser runners may remove these unused toolchains.
 * Probe after dependency installation; a fixed cleanup before npm is insufficient. */
export function reserveBrowserDisk({workspace=process.env.GITHUB_WORKSPACE||process.cwd(),minimumGiB=20,reportOnly=false,env=process.env,probe=diskCapacity,exists=existsSync,remove=path=>execFileSync('sudo',['rm','-rf','--',path],{stdio:'inherit',timeout:120000}),log=value=>console.log(JSON.stringify(value))}={}){
 if(!Number.isInteger(minimumGiB)||minimumGiB<1||minimumGiB>64)throw new Error('Invalid browser disk reservation');
 const required=minimumGiB*GiB,requiredInodes=250000,cleaned=[];
 const report=stage=>{const state=probe(workspace);if(!Number.isFinite(state.free)||!Number.isFinite(state.freeInodes)||state.free<0||state.freeInodes<0)throw new Error('Invalid browser disk capacity probe');log({event:'browser_disk_space',stage,availableGiB:Math.floor(state.free/GiB*100)/100,freeInodes:state.freeInodes,requiredGiB:minimumGiB,requiredInodes});return state;};
 const enough=state=>state.free>=required&&state.freeInodes>=requiredInodes;
 let state=report(reportOnly?'after-tests':'before-tests');
 if(reportOnly||enough(state))return {...state,cleaned};
 if(env.GITHUB_ACTIONS!=='true'||env.RUNNER_ENVIRONMENT!=='github-hosted'||env.RUNNER_OS!=='Linux')throw new Error('Refusing toolchain cleanup outside a GitHub-hosted Linux runner');
 for(const path of unusedToolchains){
  if(!exists(path))continue;
  const started=Date.now();
  try{remove(path);cleaned.push(path);}
  catch(error){log({event:'browser_disk_cleanup_failed',path,code:error.code||'cleanup_failed'});}
  log({event:'browser_disk_cleanup',path,durationMs:Date.now()-started});
  state=report('after-cleanup');if(enough(state))return {...state,cleaned};
 }
 throw new Error(`Insufficient browser disk space: need ${minimumGiB} GiB and ${requiredInodes} free inodes before recording traces and screenshots`);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{reserveBrowserDisk({minimumGiB:Number(process.env.CI_BROWSER_FREE_GIB||20),reportOnly:process.argv.includes('--report-only')});}
 catch(error){console.error(error.message);process.exitCode=1;}
}
