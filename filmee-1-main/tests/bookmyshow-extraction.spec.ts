import {readFileSync} from 'node:fs';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {extractPublicPage} from '../server/bookmyshow/extraction.js';
import {fetchPublicPage,parseListing} from '../server/bookmyshow/source.js';
import {sourceUrl,movie,now,html} from './helpers/bookmyshow';

const metadata={statusCode:200,sourceURL:sourceUrl,url:sourceUrl,proxyUsed:'basic'};
const result=(changes:any={})=>new Response(JSON.stringify({success:true,data:{html,metadata,...changes}}),{headers:{'Content-Type':'application/json'}});
afterEach(()=>vi.unstubAllEnvs());
describe('fresh basic source extraction',()=>{
    it('does not route around an explicitly selected refused direct read',async()=>{
        vi.stubEnv('BMS_SOURCE_PROVIDER','direct');
        const fetcher=vi.fn().mockResolvedValue(new Response('',{status:403}));
        await expect(fetchPublicPage(sourceUrl,AbortSignal.timeout(1000),fetcher)).rejects.toThrow('source_http_403');
        expect(fetcher).toHaveBeenCalledOnce();
    });
    it('uses an explicitly selected authorized provider without probing a denied route',async()=>{
        vi.stubEnv('BMS_SOURCE_PROVIDER','firecrawl');const fetcher=vi.fn(async()=>result());
        expect(await fetchPublicPage(sourceUrl,undefined,fetcher)).toBe(html);expect(fetcher).toHaveBeenCalledOnce();
        expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({url:sourceUrl,maxAge:0,proxy:'basic'});
    });
    it('uses the free method with no credentials or environment setup',async()=>{
        vi.stubEnv('FIRECRAWL_API_KEY','');vi.stubEnv('BMS_SOURCE_PROVIDER','');vi.stubEnv('BMS_SOURCE_AUTHORIZED','');const fetcher=vi.fn(async()=>result());
        expect(await fetchPublicPage(sourceUrl,undefined,fetcher)).toBe(html);expect(fetcher).toHaveBeenCalledOnce();expect(fetcher.mock.calls[0][0]).toBe('https://api.firecrawl.dev/v2/scrape');expect(fetcher.mock.calls[0][1].headers.Authorization).toBeUndefined();
    });
    it('keeps explicitly selected direct reads independent of the hosted extractor',async()=>{
        vi.stubEnv('BMS_SOURCE_PROVIDER','direct');
        const fetcher=vi.fn(async()=>new Response(html,{headers:{'Content-Type':'text/html'}}));
        expect(await fetchPublicPage(sourceUrl,undefined,fetcher)).toBe(html);expect(fetcher).toHaveBeenCalledOnce();
    });
    it('checks the page status rather than accepting an outer API success',async()=>{
        await expect(extractPublicPage(sourceUrl,undefined,async()=>result({metadata:{...metadata,statusCode:403}}))).rejects.toThrow('extractor_page_unavailable');
    });
    it('rejects redirected, unrelated, missing or unexpectedly routed source pages',async()=>{
        for(const changes of [{sourceURL:'https://example.com'},{url:sourceUrl.replace('ET00518674','ET00000001')},{url:sourceUrl.replace('mumbai','kolkata')},{url:sourceUrl+'?redirect=1'},{proxyUsed:'enhanced'},{proxyUsed:undefined},{sourceURL:undefined}]){
            await expect(extractPublicPage(sourceUrl,undefined,async()=>result({metadata:{...metadata,...changes}}))).rejects.toThrow();
        }
        const fetcher=vi.fn();await expect(extractPublicPage('https://example.com',undefined,fetcher)).rejects.toThrow('extractor_source_invalid');expect(fetcher).not.toHaveBeenCalled();
    });
    it('accepts a canonical slug only for the requested city and event',async()=>{
        expect(await extractPublicPage(sourceUrl,undefined,async()=>result({metadata:{...metadata,url:sourceUrl.replace('jailer-2','the-jailer-2')}}))).toBe(html);
        await expect(extractPublicPage('https://in.bookmyshow.com/explore/upcoming-movies-mumbai',undefined,async()=>result({metadata:{...metadata,sourceURL:'https://in.bookmyshow.com/explore/upcoming-movies-mumbai',url:'https://in.bookmyshow.com/explore/movies-mumbai'}}))).rejects.toThrow('extractor_source_mismatch');
    });
    it('scrolls public catalogues to discover later releases without scrolling detail pages',async()=>{
        const url='https://in.bookmyshow.com/explore/upcoming-movies-mumbai';
        const fetcher=vi.fn(async()=>result({metadata:{...metadata,sourceURL:url,url}}));
        await extractPublicPage(url,undefined,fetcher);
        const request=JSON.parse(fetcher.mock.calls[0][1].body);
        expect(request.timeout).toBe(50000);expect(request.actions).toHaveLength(16);
        expect(request.actions.filter((action:any)=>action.type==='scroll')).toEqual(Array(8).fill({type:'scroll',direction:'down'}));
        const detail=vi.fn(async()=>result());await extractPublicPage(sourceUrl,undefined,detail);
        expect(JSON.parse(detail.mock.calls[0][1].body).actions).toBeUndefined();
    });
    it('renders catalogues immediately rather than accept a successful empty SSR shell',async()=>{
        const url='https://in.bookmyshow.com/explore/upcoming-movies-bengaluru';
        const fetcher=vi.fn(async(input:string)=>input===url?new Response('<h1>Upcoming movies</h1>',{headers:{'Content-Type':'text/html'}}):result({metadata:{...metadata,sourceURL:url,url}}));
        expect(await fetchPublicPage(url,undefined,fetcher)).toBe(html);
        expect(fetcher).toHaveBeenCalledOnce();expect(fetcher.mock.calls[0][0]).toBe('https://api.firecrawl.dev/v2/scrape');
    });
    it('rejects API errors and absent or oversized HTML without inventing zero counts',async()=>{
        await expect(extractPublicPage(sourceUrl,undefined,async()=>new Response('{}',{status:429}))).rejects.toThrow('extractor_http_429');
        for(const value of ['',null,'x'.repeat(3_000_001)])await expect(extractPublicPage(sourceUrl,undefined,async()=>result({html:value}))).rejects.toThrow('extractor_response_invalid');
    });
    it('never sends an account key from the free BMS route',async()=>{
        vi.stubEnv('FIRECRAWL_API_KEY','server-test-token');const fetcher=vi.fn(async()=>result());await extractPublicPage(sourceUrl,undefined,fetcher);
        expect(fetcher.mock.calls[0][1].headers.Authorization).toBeUndefined();
        await expect(extractPublicPage(sourceUrl,undefined,async()=>{throw new Error('server-test-token');})).rejects.toThrow('extractor_request_failed');
    });
    it('verifies the captured real BMS markup, including its language-link order',()=>{
        const captured=readFileSync(new URL('./fixtures/bookmyshow/jailer-firecrawl-captured.html',import.meta.url),'utf8');
        const data=parseListing(captured,sourceUrl,movie,now.toISOString(),now);
        expect(data).toMatchObject({publishedCount:'223K+',releaseDate:'2026-10-15',languages:['Tamil','Telugu'],eventId:'ET00518674'});
        expect(()=>parseListing(captured,sourceUrl,{...movie,release_date:'2026-10-16',release_dates:{results:[]}},now.toISOString(),now)).toThrow('source_release_mismatch');
    });
});

it('retains an unchanged verified event date after a metadata edit without allowing changed dates or unrelated credits',()=>{
 const changedMovie={...movie,release_date:'2026-10-13',release_dates:{results:[]}};const options={allowUndated:true,verifiedEventId:'ET00518674',previousVerifiedReleaseDate:'2026-10-15'};
 expect(parseListing(html,sourceUrl,changedMovie,now.toISOString(),now,options).publishedCount).toBe('206K+');
 expect(()=>parseListing(html,sourceUrl,changedMovie,now.toISOString(),now)).toThrow('source_release_mismatch');
 expect(()=>parseListing(html.replace('Releasing on 15 Oct','Releasing on 16 Oct'),sourceUrl,changedMovie,now.toISOString(),now,options)).toThrow('source_release_mismatch');
 expect(()=>parseListing(html,sourceUrl,{...changedMovie,credits:{crew:[],cast:[]}},now.toISOString(),now,options)).toThrow('source_credits_unverified');
 expect(()=>parseListing(html,sourceUrl,changedMovie,now.toISOString(),now,{...options,verifiedEventId:'ET00000001'})).toThrow('source_release_mismatch');
});
