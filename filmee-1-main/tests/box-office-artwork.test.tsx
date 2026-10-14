import React from 'react';
import {act,render,screen,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {BoxOfficeHero,BoxOfficeMovieIdentity} from '../components/BoxOfficeHero';
import type {BoxOfficeMovie} from '../services/boxOfficeService';
const film=(id:string)=>({source:{id,verifiedTitle:'Prahaar - The Ujjwal Nikam Story',releaseDate:'2026-10-16',posterPath:null,filmeeMovieId:null},records:[]} as BoxOfficeMovie);
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
describe('box-office poster recovery',()=>{
 it('fills a missing poster and movie link without changing the source title',async()=>{
  const fetcher=vi.fn(async()=>new Response(JSON.stringify({posterPath:'/prahaar.jpg',tmdbId:123,filmeeMovieId:'123'})));vi.stubGlobal('fetch',fetcher);
  render(<MemoryRouter><BoxOfficeMovieIdentity movie={film('prahaar-artwork')} language="Hindi" status="Advance booking"/></MemoryRouter>);
  expect(await screen.findByRole('img')).toHaveAttribute('src','https://image.tmdb.org/t/p/w342/prahaar.jpg');
  expect(screen.getByRole('link')).toHaveAttribute('href','/movie/123');expect(screen.getByRole('heading')).toHaveTextContent('Prahaar - The Ujjwal Nikam Story');
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('uses the catalogue language for artwork even when the displayed scope is all languages',async()=>{
  const fetcher=vi.fn(async()=>new Response(JSON.stringify({posterPath:'/english.jpg',tmdbId:321,filmeeMovieId:'321'})));vi.stubGlobal('fetch',fetcher);
  render(<MemoryRouter><BoxOfficeHero movie={film('english-artwork')} artworkLanguage="English" status="Box office collections" label="Worldwide gross" amount="₹44.04 cr" metrics={[]} scope="Cumulative · All languages"/></MemoryRouter>);
  expect(await screen.findByRole('img')).toHaveAttribute('src','https://image.tmdb.org/t/p/w342/english.jpg');expect(fetcher.mock.calls[0][0]).toContain('language=English');
 });
 it('recovers an earlier image load error when a verified poster changes',async()=>{
  const movie={...film('image-change'),source:{...film('image-change').source,posterPath:'/old.jpg'}};
  const {rerender}=render(<MemoryRouter><BoxOfficeMovieIdentity movie={movie} status="Advance booking"/></MemoryRouter>);
  act(()=>screen.getByRole('img').dispatchEvent(new Event('error')));expect(screen.queryByRole('img')).toBeNull();
  rerender(<MemoryRouter><BoxOfficeMovieIdentity movie={{...movie,source:{...movie.source,posterPath:'/new.jpg'}}} status="Advance booking"/></MemoryRouter>);
  await waitFor(()=>expect(screen.getByRole('img')).toHaveAttribute('src','https://image.tmdb.org/t/p/w342/new.jpg'));
 });
 it('retries a temporary artwork failure after its negative cache expires',async()=>{
  vi.useFakeTimers();const fetcher=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(new Response(JSON.stringify({posterPath:'/recovered.jpg',tmdbId:456,filmeeMovieId:'456'})));vi.stubGlobal('fetch',fetcher);
  const {unmount}=render(<MemoryRouter><BoxOfficeMovieIdentity movie={film('retry-artwork')} status="Advance booking"/></MemoryRouter>);
  await act(async()=>{});expect(screen.queryByRole('img')).toBeNull();
  await act(async()=>vi.advanceTimersByTimeAsync(5*60_000));expect(screen.getByRole('img')).toHaveAttribute('src','https://image.tmdb.org/t/p/w342/recovered.jpg');expect(fetcher).toHaveBeenCalledTimes(2);unmount();
 });
 it('keeps the fallback when TMDB is unavailable',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>{throw new Error('offline');}));
  render(<MemoryRouter><BoxOfficeMovieIdentity movie={film('artwork-unavailable')} status="Advance booking"/></MemoryRouter>);
  await act(async()=>{});expect(screen.queryByRole('img')).toBeNull();expect(screen.getByLabelText('Poster unavailable')).toBeInTheDocument();
 });
});
