import type {Page} from '@playwright/test';
import {readCatalog,readMovie,readAllReleases} from '../../../server/box-office/catalog-store.js';
import {compactReport} from '../../../server/box-office/advance-report.js';

export async function boxOfficeFixture(language='Tamil',movie?:string){
 const data=['All','Advance'].includes(language) ? await readAllReleases(null,{movie}) : movie ? await readMovie(null,movie,language) : await readCatalog(null,language);
 const movies=movie ? data ? [data] : [] : data.movies;
 return structuredClone({language,movies:movies.map(item=>({...item,...(!movie && item.advanceReport ? {advanceReport:compactReport(item.advanceReport)} : {})}))});
}
export async function mockBoxOfficeFixture(page:Page){
 // Browser layout/control tests use captured public data. Source verification
 // and deployed readback are tested independently, without live CI requests.
 await page.route('**/api/box-office?**',async route=>{
  const url=new URL(route.request().url());
  await route.fulfill({json:await boxOfficeFixture(url.searchParams.get('language') || 'Hindi',url.searchParams.get('movie') || undefined)});
 });
}
