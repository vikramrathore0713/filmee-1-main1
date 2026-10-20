import {describe,it,expect,vi} from 'vitest';
import {reserveBrowserDisk} from '../scripts/ci-disk-space.mjs';
const GiB=1024**3;
const hosted={GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted',RUNNER_OS:'Linux'};
describe('hosted browser disk headroom',()=>{
 it('does not delete anything on a runner with sufficient space',()=>{
  const remove=vi.fn();const result=reserveBrowserDisk({probe:()=>({free:20*GiB,freeInodes:1000000}),remove,log:()=>{}});
  expect(result.cleaned).toEqual([]);expect(remove).not.toHaveBeenCalled();
 });
 it('removes only as many known unused toolchains as needed before recording traces',()=>{
  let free=2*GiB;const removed:string[]=[];
  const result=reserveBrowserDisk({env:hosted,probe:()=>({free,freeInodes:1000000}),exists:()=>true,remove:(path:string)=>{removed.push(path);free+=10*GiB;},log:()=>{}});
  expect(removed).toEqual(['/opt/hostedtoolcache/CodeQL','/usr/share/dotnet']);
  expect(result.free).toBeGreaterThanOrEqual(20*GiB);
 });
 it('never removes a developer or self-hosted runner toolchain',()=>{
  for(const env of [{},{...hosted,RUNNER_ENVIRONMENT:'self-hosted'}]){
   const remove=vi.fn();expect(()=>reserveBrowserDisk({env,probe:()=>({free:GiB,freeInodes:1000000}),exists:()=>true,remove,log:()=>{}})).toThrow('Refusing');
   expect(remove).not.toHaveBeenCalled();
  }
 });
 it('fails before tests if fixed cleanup cannot meet the requirement',()=>{
  const removed:string[]=[];
  expect(()=>reserveBrowserDisk({env:hosted,probe:()=>({free:GiB,freeInodes:1000000}),exists:()=>true,remove:(path:string)=>{removed.push(path);},log:()=>{}})).toThrow('Insufficient browser disk');
  expect(removed).toEqual(['/opt/hostedtoolcache/CodeQL','/usr/share/dotnet','/usr/local/lib/android']);
 });
 it('reports post-test disk space without deleting or failing because it is low',()=>{
  const remove=vi.fn();expect(reserveBrowserDisk({reportOnly:true,probe:()=>({free:0,freeInodes:0}),remove,log:()=>{}}).free).toBe(0);
  expect(remove).not.toHaveBeenCalled();
 });
 it('continues to a cheaper available fallback when a toolchain cleanup fails',()=>{
  let free=GiB;const remove=vi.fn((path:string)=>{if(path.includes('CodeQL'))throw {code:'ETIMEDOUT'};free=25*GiB;});
  expect(reserveBrowserDisk({env:hosted,probe:()=>({free,freeInodes:1000000}),exists:()=>true,remove,log:()=>{}}).free).toBe(25*GiB);
  expect(remove).toHaveBeenCalledTimes(2);
 });
 it('reserves more headroom for the explicit full manual selection',()=>{
  let free=5*GiB;
  const result=reserveBrowserDisk({minimumGiB:30,env:hosted,probe:()=>({free,freeInodes:1000000}),exists:()=>true,remove:()=>{free+=10*GiB;},log:()=>{}});
  expect(result.cleaned).toHaveLength(3);expect(result.free).toBeGreaterThanOrEqual(30*GiB);
 });
 it('reserves inodes even when available bytes are sufficient',()=>{
  let freeInodes=10;const remove=vi.fn(()=>{freeInodes=500000;});
  const result=reserveBrowserDisk({env:hosted,probe:()=>({free:25*GiB,freeInodes}),exists:()=>true,remove,log:()=>{}});
  expect(remove).toHaveBeenCalledOnce();expect(result.freeInodes).toBe(500000);
 });
 it('rejects an unknown capacity probe before deleting anything',()=>{
  const remove=vi.fn();expect(()=>reserveBrowserDisk({env:hosted,probe:()=>({free:NaN,freeInodes:0}),remove,log:()=>{}})).toThrow('Invalid browser disk');expect(remove).not.toHaveBeenCalled();
 });
 it('rejects invalid reservation values without deleting anything',()=>{
  for(const minimumGiB of [0,NaN,Infinity,65]){
   const remove=vi.fn();expect(()=>reserveBrowserDisk({minimumGiB,remove})).toThrow('Invalid');expect(remove).not.toHaveBeenCalled();
  }
 });
});
