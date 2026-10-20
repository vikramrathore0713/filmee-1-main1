import {describe,it,expect,vi} from 'vitest';
import {verifiedBrowserRun} from '../scripts/ci-coverage.mjs';
const repository='vikramrathore0713/filmee-1-main1',sha='a'.repeat(40),tree='c'.repeat(40);
const run={id:1,head_sha:sha,event:'pull_request',status:'completed',conclusion:'success',head_repository:{full_name:repository}};
const gate={name:'verify',conclusion:'success',steps:[{name:`Verified full core browser coverage: ${tree}`,conclusion:'success'}]};
const options={repository,sha,tree,token:'test-only-token'};
const responses=(runs:any[],jobs:any[])=>vi.fn(async url=>new Response(JSON.stringify(String(url).includes('/jobs?')?{jobs}:{workflow_runs:runs})));
describe('full same-tree browser verification evidence',()=>{
 it('links the latest successful full verification of the exact same-repository PR head',async()=>{
  const fetcher=responses([run],[gate]);expect(await verifiedBrowserRun({...options,fetcher})).toBe(`https://github.com/${repository}/actions/runs/1`);expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('does not reuse targeted-only tests, skipped coverage or a failed final gate',async()=>{
  for(const job of [{...gate,steps:[{name:`Verified full core browser coverage: ${'d'.repeat(40)}`,conclusion:'success'}]},{...gate,steps:[]},{...gate,conclusion:'failure'},{...gate,steps:[{...gate.steps[0],conclusion:'skipped'}]}])expect(await verifiedBrowserRun({...options,fetcher:responses([run],[job])})).toBeNull();
 });
 it('does not select an older green run over a newer failed or incomplete run',async()=>{
  for(const current of [{...run,conclusion:'failure'},{...run,status:'in_progress',conclusion:null}]){
   const fetcher=responses([current,run],[gate]);expect(await verifiedBrowserRun({...options,fetcher})).toBeNull();expect(fetcher).toHaveBeenCalledOnce();
  }
 });
 it('requires an exact SHA and repository, not a fork or a different source tree',async()=>{
  for(const current of [{...run,head_sha:'b'.repeat(40)},{...run,head_repository:{full_name:'other/repo'}}])expect(await verifiedBrowserRun({...options,fetcher:responses([current],[gate])})).toBeNull();
 });
 it('falls back to executing browsers if GitHub evidence cannot be retrieved',async()=>{
  for(const fetcher of [async()=>new Response('',{status:403}),async()=>{throw new Error('network');}])expect(await verifiedBrowserRun({...options,fetcher})).toBeNull();
  const fetcher=vi.fn();expect(await verifiedBrowserRun({...options,token:'',fetcher})).toBeNull();expect(fetcher).not.toHaveBeenCalled();
 });
});
