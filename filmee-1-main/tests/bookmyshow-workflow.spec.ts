import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const execute=promisify(execFile);
const script=fileURLToPath(new URL('../scripts/refresh-bookmyshow.sh',import.meta.url));
const trackerScript=fileURLToPath(new URL('../scripts/refresh-bms-tracker.sh',import.meta.url));
async function run(fixture:(url:URL,attempt:number)=>{status?:number;body:any},target=script,extraEnv:Record<string,string>={}){
    const calls:string[]=[];
    const attempts=new Map<string,number>();
    const server=createServer((req,res)=>{
        const url=new URL(req.url!,'http://fixture.local');
        if(url.pathname==='/identity')return res.end(JSON.stringify({value:'fixture-identity'}));
        calls.push(url.search);
        const attempt=(attempts.get(url.search) || 0)+1;attempts.set(url.search,attempt);
        expect(req.method).toBe('POST');expect(req.headers.authorization).toBe('Bearer fixture-identity');
        const result=fixture(url,attempt);
        res.statusCode=result.status || 200;
        res.end(typeof result.body==='string'?result.body:JSON.stringify(result.body));
    });
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
    try{
        const options={env:{...process.env,BASE_URL:origin,ACTIONS_ID_TOKEN_REQUEST_URL:`${origin}/identity?fixture=1`,ACTIONS_ID_TOKEN_REQUEST_TOKEN:'fixture-request',...extraEnv},timeout:15000};
        try{return {...await execute('bash',[target],options),code:0,calls};}
        catch(error:any){return {stdout:error.stdout as string,stderr:error.stderr as string,code:error.code as number,calls};}
    }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
}
const available=(url:URL)=>{
    if(url.searchParams.has('inventory'))return {body:{sources:[{index:0}]}};
    if(url.searchParams.has('source'))return {body:{status:'available',count:4}};
    if(url.searchParams.has('page'))return {body:{totalPages:1,sources:[],movies:['1','1','2']}};
    return url.searchParams.get('movie')==='1'?{body:{status:'available',listings:[]}}:{body:{status:'unavailable',reason:'source_release_mismatch'}};
};
describe('authenticated background refresh requests',()=>{
    it('rejects incomplete publication diagnostics instead of reporting null counts as success',async()=>{
        const result=await run(url=>url.searchParams.has('inventory')?{body:{movies:[{movieId:'1'}]}}:url.searchParams.has('movie')?{body:{status:'available'}}:{body:{status:'available',movies:1,eligibleMovies:null}},trackerScript);
        expect(result.code).not.toBe(0);
    });
    it('uses only the two IST schedules and keeps discovery independent',()=>{
        const workflow=readFileSync(new URL('../../.github/workflows/bookmyshow-refresh.yml',import.meta.url),'utf8');
        expect(workflow).toContain("cron: '30 4 * * *'");expect(workflow).toContain("cron: '30 16 * * *'");
        expect(workflow).not.toContain('  push:');expect(workflow).not.toContain('needs: tracker');
    });
    it('only forces a new current-period reading when explicitly requested by the private operator job',async()=>{
        const result=await run(url=>url.searchParams.has('inventory')?{body:{movies:[{movieId:'1'}]}}:url.searchParams.has('movie')?{body:{status:'available'}}:{body:{status:'available',movies:1,eligibleMovies:1,withDailyHistory:0,withWeeklyHistory:0,preparedAt:'2026-10-20T04:30:00Z',sourceUpdatedAt:'2026-10-20T04:30:00Z'}},trackerScript,{FORCE_BMS_REFRESH:'true'});
        expect(result.code).toBe(0);expect(result.calls).toEqual(['?tracker=1&inventory=1','?tracker=1&movie=1&force=1','?tracker=1']);
    });
    it('refreshes each tracker movie once before publishing the shared cached leaderboard',async()=>{
        const result=await run(url=>url.searchParams.has('inventory')?{body:{movies:[{movieId:'1'},{movieId:'2'},{movieId:'1'}]}}:url.searchParams.has('movie')?{body:{status:'available'}}:{body:{status:'available',movies:2,eligibleMovies:2,withDailyHistory:0,withWeeklyHistory:0,preparedAt:'2026-10-20T04:30:00Z',sourceUpdatedAt:'2026-10-20T04:30:00Z'}},trackerScript);
        expect(result.code).toBe(0);expect(result.calls).toEqual(['?tracker=1&inventory=1','?tracker=1&movie=1','?tracker=1&movie=2','?tracker=1']);
    });
    it('keeps partial tracker refreshes observable while publishing the bounded saved readings',async()=>{
        const result=await run(url=>url.searchParams.has('inventory')?{body:{movies:[{movieId:'1'}]}}:url.searchParams.has('movie')?{body:{status:'stale'}}:{body:{status:'available',movies:1,eligibleMovies:1,withDailyHistory:0,withWeeklyHistory:0,preparedAt:'2026-10-20T04:30:00Z',sourceUpdatedAt:'2026-10-20T04:30:00Z'}},trackerScript);
        expect(result.code).not.toBe(0);expect(result.calls.at(-1)).toBe('?tracker=1');expect(result.stderr).toContain('remain delayed');
    });
    it('refreshes and deduplicates films while withholding unverified matches',async()=>{
        const result=await run(available);
        expect(result.code).toBe(0);expect(result.calls).toEqual(['?inventory=1','?source=0','?page=1','?movie=1','?movie=2']);
        expect(result.stdout).toContain('1 verified films, 1 unverified or out-of-window films withheld, 0 fetch/cache/source failures');
    });
    it('identifies the production redirect without following it or parsing its message as JSON',async()=>{
        const result=await run(()=>({status:308,body:'Redirecting...'}));
        expect(result.code).not.toBe(0);expect(result.calls).toEqual(['?inventory=1']);
        expect(result.stderr).toContain('HTTP 308 redirect');expect(result.stderr).toContain('canonical deployment host');
        expect(result.stderr).not.toContain('parse error');
    });
    it('retries temporary inventory and movie failures without a visitor',async()=>{
        const result=await run((url,attempt)=>attempt===1 && (url.searchParams.has('inventory') || url.searchParams.get('movie')==='1')?{status:503,body:{reason:'temporarily_unavailable'}}:available(url));
        expect(result.code).toBe(0);expect(result.calls.filter(value=>value==='?inventory=1')).toHaveLength(2);
        expect(result.calls.filter(value=>value==='?movie=1')).toHaveLength(2);expect(result.stdout).toContain('0 fetch/cache/source failures');
    },15000);
    it('keeps exhausted server failures unsuccessful',async()=>{
        const result=await run(()=>({status:503,body:{reason:'server_cache_read_failed'}}));
        expect(result.code).not.toBe(0);expect(result.calls).toHaveLength(2);expect(result.stderr).toContain('failed after two attempts (HTTP 503)');
    });
    it('fails clearly on an HTTP 200 HTML page',async()=>{
        const result=await run(()=>({body:'<html>Unavailable</html>'}));
        expect(result.code).not.toBe(0);expect(result.calls).toHaveLength(1);expect(result.stderr).toContain('expected JSON');
    });
    it('does not retry an unauthorized request',async()=>{
        const result=await run(()=>({status:401,body:{error:'Unauthorized'}}));
        expect(result.code).not.toBe(0);expect(result.calls).toHaveLength(1);expect(result.stderr).toContain('HTTP 401');
    });
    it('keeps partial regional coverage unsuccessful even when some films refresh',async()=>{
        const result=await run(url=>url.searchParams.has('page')?{body:{totalPages:1,sources:[{reason:'source_http_403'}],movies:['1']}}:available(url));
        expect(result.code).not.toBe(0);expect(result.stdout).toContain('1 verified films');
        expect(result.stdout).toContain('1 fetch/cache/source failures');
    });
});
