import {annotateCollections} from '../../utils/collectionModel.js';
import { load } from 'cheerio';
import {parseAdvance} from './advance.js';
import {requestSource,SourceError} from './source-request.js';
import {collectionDay,readDailyTrend} from './daily-collections.js';
export const LISTING_URL = 'https://www.sacnilk.com/entertainmenttopbar/Box_Office_Collection?hl=en';
export const PILOT_TITLE = 'Drishyam 3: The Conclusion';
const text = s => s.replace(/\s+/g, ' ').trim();
export function amountInCrore(value) {
  const m = text(value).match(/₹\s*([\d,]+(?:\.\d+)?)\s*(?:Cr\b|Crores?\b)/i);
  if (!m) throw new Error('Unrecognized INR crore amount');
  const amount = Number(m[1].replaceAll(',', ''));
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Invalid amount');
  return amount;
}
export function discoverPilot(html) {
  const $ = load(html); const urls = new Set();
  $('a[href^="/movie/"]').each((_, a) => {
    const label = text($(a).text());
    if (label === PILOT_TITLE || label === `${PILOT_TITLE} (Bollywood)`) urls.add(new URL($(a).attr('href'), LISTING_URL).href);
  });
  if (urls.size !== 1) throw new Error('Pilot title missing or ambiguous in source listing');
  return [...urls][0];
}
export function parseSourceMovie(html, sourceUrl, importedAt, expected = null) {
  const $ = load(html);
  const graph = $('script[type="application/ld+json"]').toArray().flatMap(el => {
    try { const j = JSON.parse($(el).text()); return j['@graph'] || [j]; } catch { return []; }
  });
  const movie = graph.find(j => j['@type'] === 'Movie');
  if (!movie?.name || expected?.verifiedTitle===PILOT_TITLE && movie.name!==PILOT_TITLE || !/^2026-\d{2}-\d{2}$/.test(movie?.datePublished || '')) throw new Error('Source movie title or 2026 release year not verified');
  if ($('link[rel="canonical"]').attr('href') !== sourceUrl) throw new Error('Canonical URL mismatch');
  const id = JSON.parse($('#ratingWidgetConfig').text() || '{}').targets?.movie?.fields?.movie_id;
  if(expected?.sourceMovieId && id && String(id)!==expected.sourceMovieId) throw new Error('Source movie ID mismatch');
  const movieId=expected?.id || 'sacnilk-drishyam-conclusion-2026';
  const records = [];
  const add = (metric, territory, language, scope, amount, period = 'to-date', releaseDay = null, url = sourceUrl) => {
    const key = ['sacnilk', id || sourceUrl.split('/').pop(), period, territory, language, metric, scope].join('|');
    const existing=records.find(r=>r.id===key);
    if(existing){if(existing.amount!==amount || existing.releaseDay!==releaseDay)throw new Error('Conflicting duplicate source rows');return;}
    records.push({ id: key, movieId, collectionDate: period === 'to-date' ? null : period, reportingPeriod: period, releaseDay, territory, language, currency: 'INR', metric, scope, amount, unit: 'crore', status: null, sourceUrl: url, importedAt });
  };
  for (const [label, metric, territory] of [['Worldwide','worldwide_gross','worldwide'], ['India Net','india_net','India'], ['India Gross','india_gross','India'], ['Overseas','overseas_gross','overseas']]) {
    const candidates = $('div').filter((_, el) => $(el).children().length === 0 && text($(el).text()) === label);
    const values = candidates.toArray().map(el => $(el).parent().contents().toArray().map(node=>$(node).text()).join(' ')).filter(v => /₹/.test(v));
    const properties=Array.isArray(movie.additionalProperty) ? movie.additionalProperty : [movie.additionalProperty];
    const structured=metric==='worldwide_gross' ? properties.find(p=>p?.name==='Worldwide Gross Collection')?.value : null;
    if(structured) {
      const value=amountInCrore(structured);
      if(values.length && amountInCrore(values[0])!==value) throw new Error('Structured and labeled worldwide figures disagree');
      add(metric,territory,'all','cumulative',value);
    } else if (values.length) add(metric, territory, 'all', 'cumulative', amountInCrore(values[0]));
  }
  // Each version's explicit source rows stay separate from all-language totals.
  $('.dw-days').each((_, list) => {
    const heading = text($(list).closest('section').find('h2').first().text());
    const language = heading.match(/([A-Za-z]+) Version - Daily Net Collection/)?.[1] || (/All Languages?|All India/i.test(heading) ? 'all' : null);
    if (!language) throw new Error('Daily table language label changed');
    $(list).find('.dw-day').each((__, row) => {
      const day = Number($(row).attr('data-day')); const dateLabel = text($(row).find('.dw-dt').text());
      if (!Number.isInteger(day) || day < 0 || day>1500) throw new Error('Invalid daily date');
      const expectedDate=collectionDay(movie.datePublished,day);
      const date = new Date(`${dateLabel} ${/\b\d{4}\b/.test(dateLabel) ? '' : expectedDate.slice(0,4)} 12:00:00 UTC`);
      if (Number.isNaN(+date)||date.toISOString().slice(0,10)!==expectedDate) throw new Error('Invalid daily date');
      const href=$(row).attr('href');const url=href?new URL(href,sourceUrl):new URL(sourceUrl);
      if(url.origin!=='https://www.sacnilk.com')throw new Error('Untrusted daily collection URL');
      add('india_net', 'India', language.toLowerCase(), 'daily', amountInCrore($(row).find('.dw-net').text()), expectedDate, day, url.href);
    });
  });
  // Released-film pages can publish an all-language table plus one panel per
  // dubbed version. These rows are the source's explicit net and gross values;
  // retain them separately so the public detail can filter by language.
  const languagePanels=new Map();
  $('[data-ds-dlang]').each((_,chip)=>{
    const key=$(chip).attr('data-ds-dlang'),raw=text($(chip).text()).toLowerCase(),label=/^all(?: languages?)?$/.test(raw)?'all':raw;
    if(!key||languagePanels.has(key)||!['all','hindi','telugu','tamil','kannada','malayalam','english'].includes(label))throw new Error('Daily panel language label changed');
    languagePanels.set(key,label);
  });
  const panels=$('[data-ds-dpanel]');
  if(languagePanels.size||panels.length){
    if(!languagePanels.size||panels.length!==languagePanels.size)throw new Error('Daily language panels incomplete');
    panels.each((_,panel)=>{
      const key=$(panel).attr('data-ds-dpanel'),language=languagePanels.get(key);
      if(!language)throw new Error('Unknown daily language panel');
      const headings=$(panel).find('thead th').toArray().map(node=>text($(node).text()).toLowerCase());
      if(headings.length<3||!headings[1].includes('net')||!headings[2].includes('gross'))throw new Error('Daily language money columns changed');
      let count=0;
      $(panel).find('tbody tr').each((__,row)=>{
        const cells=$(row).find('td'),match=text(cells.eq(0).find('a').first().text()).match(/^Day (\d+)$/);
        if(!match)return;
        const day=Number(match[1]);if(!Number.isInteger(day)||day<1||day>1500)throw new Error('Invalid daily language day');
        const expectedDate=collectionDay(movie.datePublished,day),href=cells.eq(0).find('a[href]').attr('href');
        const url=href?new URL(href,sourceUrl):new URL(sourceUrl);if(url.origin!=='https://www.sacnilk.com')throw new Error('Untrusted daily language URL');
        add('india_net','India',language,'daily',amountInCrore(cells.eq(1).text()),expectedDate,day,url.href);
        add('india_gross','India',language,'daily',amountInCrore(cells.eq(2).text()),expectedDate,day,url.href);
        count++;
      });
      if(!count)throw new Error('Daily language panel has no days');
    });
  }
  const trend=readDailyTrend($,movie.datePublished,records);
  for(const row of trend){
    // A directly published all-language card takes precedence over its rounded
    // chart counterpart. Language versions are never added to either total.
    const published=records.find(record=>record.metric==='india_net'&&record.scope==='daily'&&record.language==='all'&&record.collectionDate===row.date);
    if(published&&Math.abs(published.amount-row.net)>0.00500001)throw new Error('Conflicting daily collection chart and cards');
    if(!published)add('india_net','India','all','daily',row.net,row.date,row.day);
    if(row.gross!==null&&!records.some(record=>record.metric==='india_gross'&&record.scope==='daily'&&record.language==='all'&&record.collectionDate===row.date))add('india_gross','India','all','daily',row.gross,row.date,row.day);
  }
  if (!records.length) throw new Error('Collection layout changed: no labeled figures');
  // Chart exposes gross values explicitly; never compute them with a tax formula.
  const gross = html.match(/const grossData = (\[[\d.,\s]+\]);/);
  const dailyNet = records.filter(r => r.scope === 'daily');
  if (gross && !trend.length) {
    const values = JSON.parse(gross[1]);
    const candidates=dailyNet.filter(r=>r.language==='all');
    const chartRows=candidates.length ? candidates : [...new Set(dailyNet.map(r=>r.language))].length===1 ? dailyNet : [];
    // Gross charts sometimes include days outside the rendered net table.
    // Without explicit date alignment, omit them rather than guess a mapping.
    if(chartRows.length && values.length===chartRows.length) values.forEach((v,i) => { if (!Number.isFinite(v) || v < 0) throw new Error('Invalid gross chart'); const r=chartRows[i]; add('india_gross','India',r.language,'daily',v,r.collectionDate,r.releaseDay,r.sourceUrl); });
  }
  if (new Set(records.map(r=>r.id)).size !== records.length) throw new Error('Duplicate source rows');
  return annotateCollections({ source: { ...expected,id:movieId, sourceName:'Sacnilk', sourceMovieId:id ? String(id) : null, canonicalUrl:sourceUrl, verifiedTitle:movie.name, releaseYear:2026, releaseDate:movie.datePublished, filmeeMovieId:null, tmdbId:null, posterPath:null, lastSuccessfulFetch:importedAt,lastDetailSuccessfulFetch:importedAt, identityEvidence:{director:movie.director?.name || null,cast:(Array.isArray(movie.actor) ? movie.actor : movie.actor ? [movie.actor] : []).map(actor=>actor.name).filter(Boolean).slice(0,20)}, sourceUpdatedAt:$('meta[property="article:modified_time"]').attr('content') || null }, records },importedAt);
}
export function parsePilot(html,url,at) {return parseSourceMovie(html,url,at,{id:'sacnilk-drishyam-conclusion-2026',verifiedTitle:PILOT_TITLE});}
export async function fetchPage(url, fetcher, deadline) {
  return requestSource(url,{fetcher,deadline,options:{headers:{'User-Agent':'FILMEE-BoxOffice/1.0 (authorized import)','Accept':'text/html'}},validate:html=>{
   if(/<title>[^<]*(?:just a moment|access denied|captcha)|cf-chl-|g-recaptcha/i.test(html))throw new SourceError('source_access_restricted','fetch');
  }});
}
export async function fetchPilot(fetcher=fetch) {
  const deadline=AbortSignal.timeout(40000);
  const url=discoverPilot(await fetchPage(LISTING_URL,fetcher,deadline));
  if(new URL(url).origin !== 'https://www.sacnilk.com') throw new Error('Unexpected source host');
  const html=await fetchPage(url,fetcher,deadline);
  const result=parsePilot(html,url,new Date().toISOString());
  const $=load(html);const link=$('a[href]').toArray().map(el=>$(el).attr('href')).find(href=>/^\/livetracker\/[^/]+_Advance-Booking-Live$/.test(href));
  if(link) {
    const advanceUrl=new URL(link,url).href;
    result.records.push(...parseAdvance(await fetchPage(advanceUrl,fetcher,deadline),advanceUrl,new Date().toISOString(),result.source));
    result.source.lastSuccessfulFetch=new Date().toISOString();
  }
  return result;
}
