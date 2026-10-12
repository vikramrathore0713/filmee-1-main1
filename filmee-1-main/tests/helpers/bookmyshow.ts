export const now = new Date('2026-10-11T12:00:00Z');
export const sourceUrl = 'https://in.bookmyshow.com/movies/mumbai/jailer-2/ET00518674';
export const movie = { id: 1234139, title: 'Jailer 2', original_language:'ta', release_date: '2026-10-15', credits: { crew: [{ name: 'Nelson Dilipkumar', job: 'Director' }], cast: [{ name: 'Rajinikanth' }, { name: 'Vidya Balan' }] } };
// Representative HTML uses observed public labels; it is not a captured live DOM.
export const html = `<html><body><nav>BookMyShow</nav><div>Releasing on 15 Oct, 2026</div><h1>Jailer 2</h1><div><span>206K+</span><span>are interested</span></div><a href="/explore/movies-tamil-mumbai">Tamil</a><a href="/explore/movies-telugu-mumbai">Telugu</a><h4>About the movie</h4><div>Rajinikanth Actor</div><div>Vidya Balan Actor</div><div>Nelson Dilipkumar Director, Writer</div><div><a href="/explore/movies-hindi-mumbai">Hindi</a></div></body></html>`;

// Serve representative source fixtures through the actual rendered-page
// response contract, while leaving direct detail/TMDB requests unchanged.
export const renderedCatalogueFetch = (resolve: (url: URL | string, init?: RequestInit) => Promise<Response>) =>
    async (input: URL | string, init?: RequestInit) => {
        if(String(input)!=='https://api.firecrawl.dev/v2/scrape')return resolve(input,init);
        const {url}=JSON.parse(String(init?.body));
        const response=await resolve(url,init);
        if(!response.ok)return response;
        return new Response(JSON.stringify({success:true,data:{html:await response.text(),metadata:{statusCode:200,sourceURL:url,url,proxyUsed:'basic'}}}),{headers:{'Content-Type':'application/json'}});
    };
