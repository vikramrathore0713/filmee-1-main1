import {readFileSync} from 'node:fs';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {extractPublicPage} from '../server/bookmyshow/extraction.js';
import {fetchPublicPage,parseListing} from '../server/bookmyshow/source.js';
import {sourceUrl,movie,now,html} from './helpers/bookmyshow';

const metadata={statusCode:200,sourceURL:sourceUrl,url:sourceUrl,proxyUsed:'basic'};
const result=(changes:any={})=>new Response(JSON.stringify({success:true,data:{html,metadata,...changes}}),{headers:{'Content-Type':'application/json'}});
afterEach(()=>vi.unstubAllEnvs());
describe('fresh basic source extraction',()=>{
    it('uses fresh verified HTML after a refused direct read',async()=>{
        const fetcher=vi.fn().mockResolvedValueOnce(new Response('',{status:403})).mockResolvedValueOnce(result());
        expect(await fetchPublicPage(sourceUrl,AbortSignal.timeout(1000),fetcher)).toBe(html);
        const [url,request]=fetcher.mock.calls[1];expect(url).toBe('https://api.firecrawl.dev/v2/scrape');
        expect(JSON.parse(request.body)).toMatchObject({url:sourceUrl,maxAge:0,formats:['html'],proxy:'basic'});
    });
    it('keeps successful direct reads independent of the hosted extractor',async()=>{
        const fetcher=vi.fn(async()=>new Response(html,{headers:{'Content-Type':'text/html'}}));
        expect(await fetchPublicPage(sourceUrl,undefined,fetcher)).toBe(html);expect(fetcher).toHaveBeenCalledOnce();
    });
    it('checks the page status rather than accepting an outer API success',async()=>{
        await expect(extractPublicPage(sourceUrl,undefined,async()=>result({metadata:{...metadata,statusCode:403}}))).rejects.toThrow('extractor_page_unavailable');
    });
    it('rejects redirected, unrelated, missing or unexpectedly routed source pages',async()=>{
        for(const changes of [{sourceURL:'https://example.com'},{url:sourceUrl.replace('jailer-2','wrong')},{proxyUsed:'enhanced'},{proxyUsed:undefined},{sourceURL:undefined}]){
            await expect(extractPublicPage(sourceUrl,undefined,async()=>result({metadata:{...metadata,...changes}}))).rejects.toThrow();
        }
        const fetcher=vi.fn();await expect(extractPublicPage('https://example.com',undefined,fetcher)).rejects.toThrow('extractor_source_invalid');expect(fetcher).not.toHaveBeenCalled();
    });
    it('rejects API errors and absent or oversized HTML without inventing zero counts',async()=>{
        await expect(extractPublicPage(sourceUrl,undefined,async()=>new Response('{}',{status:429}))).rejects.toThrow('extractor_http_429');
        for(const value of ['',null,'x'.repeat(3_000_001)])await expect(extractPublicPage(sourceUrl,undefined,async()=>result({html:value}))).rejects.toThrow('extractor_response_invalid');
    });
    it('keeps optional credentials on the server request and out of diagnostics',async()=>{
        vi.stubEnv('FIRECRAWL_API_KEY','server-test-token');const fetcher=vi.fn(async()=>result());await extractPublicPage(sourceUrl,undefined,fetcher);
        expect(fetcher.mock.calls[0][1].headers.Authorization).toBe('Bearer server-test-token');
        await expect(extractPublicPage(sourceUrl,undefined,async()=>{throw new Error('server-test-token');})).rejects.toThrow('extractor_request_failed');
    });
    it('verifies the captured real BMS markup, including its language-link order',()=>{
        const captured=readFileSync(new URL('./fixtures/bookmyshow/jailer-firecrawl-captured.html',import.meta.url),'utf8');
        const data=parseListing(captured,sourceUrl,movie,now.toISOString(),now);
        expect(data).toMatchObject({publishedCount:'223K+',releaseDate:'2026-10-15',languages:['Tamil','Telugu'],eventId:'ET00518674'});
        expect(()=>parseListing(captured,sourceUrl,{...movie,release_date:'2026-10-16',release_dates:{results:[]}},now.toISOString(),now)).toThrow('source_release_mismatch');
    });
});
