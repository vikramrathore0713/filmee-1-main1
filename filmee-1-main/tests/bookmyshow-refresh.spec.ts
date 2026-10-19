import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {generateKeyPairSync,sign} from 'node:crypto';
import {interestRefreshBoundary,nextInterestRefresh,interestWindowDates} from '../utils/bookMyShow.js';
import {createInterestService} from '../server/bookmyshow/service.js';
import {createRefreshService} from '../server/bookmyshow/refresh.js';
import {validClaims,verifyGitHubToken} from '../server/bookmyshow/github-auth.js';
import refreshHandler from '../api/bookmyshow-refresh.js';
import {movie,html,sourceUrl,renderedCatalogueFetch} from './helpers/bookmyshow';

const catalogue=`<a href="${sourceUrl}"><img alt="Jailer 2"></a>`;
const response=(body:string)=>new Response(body,{headers:{'Content-Type':'text/html'}});
beforeEach(()=>vi.stubEnv('TMDB_API_KEY','test-key'));
afterEach(()=>vi.unstubAllEnvs());
describe('shared 10 AM / 10 PM fixed EST refresh',()=>{
    it('uses the exact twice-daily boundary before, at and after 10pm EST without DST shifts',()=>{
        expect(interestRefreshBoundary(new Date('2026-10-11T02:59:59.999Z')).toISOString()).toBe('2026-10-10T15:00:00.000Z');
        expect(nextInterestRefresh(new Date('2026-10-11T02:59:59.999Z')).toISOString()).toBe('2026-10-11T03:00:00.000Z');
        expect(interestRefreshBoundary(new Date('2026-10-11T03:00:00Z')).toISOString()).toBe('2026-10-11T03:00:00.000Z');
        expect(nextInterestRefresh(new Date('2026-10-11T03:00:00Z')).toISOString()).toBe('2026-10-11T15:00:00.000Z');
        expect(nextInterestRefresh(new Date('2026-12-31T18:30:00Z')).toISOString()).toBe('2027-01-01T03:00:00.000Z');
        expect(interestWindowDates(new Date('2026-08-31T12:00:00Z'))).toEqual({start:'2026-09-01',end:'2027-02-28'});
    });
    it('expires a count checked at 9:59pm at 10pm, including across a cold start',async()=>{
        let now=new Date('2026-10-11T02:59:00Z');const saved=new Map<string,any>();
        const db={doc:(path:string)=>({get:async()=>({data:()=>saved.get(path)}),set:async(value:any)=>saved.set(path,value)})};
        const fetcher=vi.fn(renderedCatalogueFetch(async(url:URL|string)=>String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : response(String(url).includes('/explore/') ? catalogue : html)));
        const get=createInterestService({db,fetcher,clock:()=>now});await get('1234139');expect(fetcher).toHaveBeenCalledTimes(16);
        now=new Date('2026-10-11T02:59:59Z');await createInterestService({db,fetcher,clock:()=>now})('1234139');expect(fetcher).toHaveBeenCalledTimes(16);
        now=new Date('2026-10-11T03:00:00Z');const data=await createInterestService({db,fetcher,clock:()=>now})('1234139');expect(fetcher).toHaveBeenCalledTimes(32);expect(data.listings[0].checkedAt).toBe(now.toISOString());
    });
    it('keeps access denials backed off across the next schedule boundary',async()=>{
        let now=new Date('2026-10-11T02:59:00Z');const saved=new Map<string,any>();
        const db={doc:(path:string)=>({get:async()=>({data:()=>saved.get(path)}),set:async(value:any)=>saved.set(path,value)})};
        const fetcher=vi.fn(renderedCatalogueFetch(async(url:URL|string)=>String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : new Response('',{status:403})));
        const get=createInterestService({db,fetcher,clock:()=>now});expect((await get('1234139')).reason).toBe('extractor_http_403');
        expect(saved.get('bookmyshow_interest_cache/movie-1234139').retryAfter).toBe(+new Date('2026-10-11T08:59:00Z'));
        await get('1234139');expect(fetcher).toHaveBeenCalledTimes(15);
        now=new Date('2026-10-11T03:00:00Z');await get('1234139');expect(fetcher).toHaveBeenCalledTimes(15);
        now=new Date('2026-10-11T08:59:00Z');await get('1234139');expect(fetcher).toHaveBeenCalledTimes(30);
    });
    it('discovers unvisited eligible films while excluding released, undated and distant films',async()=>{
        const clock=()=>new Date('2026-10-11T03:00:00Z');const getInterests={catalogue:vi.fn(async()=>[{title:'Jailer 2',sourceUrl}])};
        const fetcher=vi.fn(async()=>new Response(JSON.stringify({page:1,total_pages:3,results:[movie,{...movie,id:2,release_date:'2026-10-11'},{...movie,id:3,release_date:'2027-04-12'},{...movie,id:4,release_date:''},{...movie,id:5,title:'Unlisted',original_title:'Unlisted'},{...movie,id:6,original_language:'bn'},{...movie,id:7,original_language:undefined}]})));
        const data=await createRefreshService({getInterests,fetcher,clock})(1);
        expect(data.movies).toEqual(['1234139']);expect(data.totalPages).toBe(3);expect(data.window).toEqual({start:'2026-10-12',end:'2027-04-11'});
        const url=new URL(fetcher.mock.calls[0][0]);expect(url.pathname).toBe('/3/discover/movie');expect(url.searchParams.get('primary_release_date.gte')).toBe(data.window.start);expect(url.searchParams.get('primary_release_date.lte')).toBe(data.window.end);
        for(const filter of ['region','with_origin_country','with_release_type'])expect(url.searchParams.has(filter)).toBe(false);
        expect(new Set(url.searchParams.get('with_original_language')?.split('|'))).toEqual(new Set(['hi','ta','te','kn','ml','en','pa']));
    });
    it('stops scheduled scans when the catalogue is blocked instead of fetching every movie',async()=>{
        const fetcher=vi.fn();const getInterests={catalogue:async()=>{throw new Error('blocked');}};
        await expect(createRefreshService({getInterests,fetcher})(1)).rejects.toThrow('blocked');expect(fetcher).not.toHaveBeenCalled();
    });
    it('rejects invalid or incomplete TMDB discovery without claiming full refresh coverage',async()=>{
        const getInterests={catalogue:async()=>[]};
        for(const body of [{page:2,total_pages:1,results:[]},{page:1,total_pages:501,results:[]},{page:1,total_pages:1,results:'broken'}]){
            await expect(createRefreshService({getInterests,fetcher:async()=>new Response(JSON.stringify(body))})(1)).rejects.toThrow('tmdb_discovery_invalid');
        }
    });
});
describe('scheduled refresh authentication',()=>{
    const now=Math.floor(Date.now()/1000);const ref='refs/heads/main';const claims={iss:'https://token.actions.githubusercontent.com',aud:'filmee-bookmyshow',repository:'vikramrathore0713/filmee-1-main1',ref,workflow_ref:`vikramrathore0713/filmee-1-main1/.github/workflows/bookmyshow-refresh.yml@${ref}`,event_name:'schedule',iat:now,nbf:now,exp:now+300};
    it('accepts only the exact workflow, audience, refs, expiry and supported events',()=>{
        expect(validClaims(claims,now)).toBe(true);
        const preview='refs/heads/preview/bookmyshow-interests';expect(validClaims({...claims,ref:preview,event_name:'push',workflow_ref:claims.workflow_ref.replace(ref,preview)},now)).toBe(true);
        const fix='refs/heads/preview/bookmyshow-refresh-fix';expect(validClaims({...claims,ref:fix,event_name:'push',workflow_ref:claims.workflow_ref.replace(ref,fix)},now)).toBe(true);
        expect(validClaims({...claims,event_name:'push'},now)).toBe(true);
        for(const changed of [{aud:'filmee-box-office'},{ref:'refs/pull/77/merge'},{ref:'refs/heads/preview/arbitrary'},{repository:'other/repo'},{workflow_ref:'another'},{event_name:'pull_request'},{exp:now-1}])expect(validClaims({...claims,...changed},now)).toBe(false);
    });
    it('verifies the issuer signature and rejects a forged identity',async()=>{
        const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});const jwk={...publicKey.export({format:'jwk'}),kid:'bms-refresh-test'};
        const header=Buffer.from(JSON.stringify({alg:'RS256',kid:jwk.kid})).toString('base64url');const payload=Buffer.from(JSON.stringify(claims)).toString('base64url');const unsigned=`${header}.${payload}`;const token=`${unsigned}.${sign('RSA-SHA256',Buffer.from(unsigned),privateKey).toString('base64url')}`;
        const fetcher=vi.fn(async()=>new Response(JSON.stringify({keys:[jwk]})));expect(await verifyGitHubToken(token,fetcher)).toMatchObject({repository:claims.repository});expect(await verifyGitHubToken(`${unsigned}.Zm9yZ2Vk`,fetcher)).toBe(false);
    });
    it('keeps the batch endpoint private and rejects unsupported methods',async()=>{
        const res=()=>({setHeader:vi.fn(),status:vi.fn().mockReturnThis(),json:vi.fn()});
        const get=res();await refreshHandler({method:'GET'},get);expect(get.status).toHaveBeenCalledWith(405);
        const post=res();await refreshHandler({method:'POST',headers:{}},post);expect(post.status).toHaveBeenCalledWith(401);
    });
});
