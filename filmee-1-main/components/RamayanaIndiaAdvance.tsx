import React from 'react';
import {Link} from 'react-router-dom';
import {Clock3,Globe2,IndianRupee} from 'lucide-react';
import type {BoxOfficeMovie} from '../services/boxOfficeService';
import {advanceBookingSummary} from '../services/boxOfficeService';
import {advanceGross} from './AdvanceBookingReport';
import {BoxOfficeMovieIdentity} from './BoxOfficeHero';
import {boxOfficePath} from '../utils/boxOfficeIds.js';
import {boxOfficeTimestamp} from '../utils/boxOfficeFreshness';
import {RAMAYANA_INR_ID,RAMAYANA_OVERSEAS_ID,RAMAYANA_RELEASE_URL,hasRamayanaIndiaAdvance,isRamayanaIndia} from '../utils/ramayanaAdvance.js';

export function RamayanaAdvanceNavigation({movie}:{movie:BoxOfficeMovie}){
 const india=isRamayanaIndia(movie);
 if(!india && movie.source.id!==RAMAYANA_OVERSEAS_ID)return null;
 return <nav className="bo-advance-markets" aria-label="Ramayana advance reports">
  <Link to={`${boxOfficePath(RAMAYANA_INR_ID)}?language=Advance`} aria-current={india?'page':undefined}><IndianRupee size={16} aria-hidden="true"/><span>India & worldwide<small>INR · Sacnilk</small></span></Link>
  <Link to={`${boxOfficePath(RAMAYANA_OVERSEAS_ID)}?language=Advance`} aria-current={!india?'page':undefined} className="bo-overseas-link"><Globe2 size={16} aria-hidden="true"/><span>Overseas<small>$ · Boxoffy</small></span></Link>
 </nav>;
}

export function RamayanaIndiaAdvance({movie,children}:{movie:BoxOfficeMovie;children:React.ReactNode}){
 const available=hasRamayanaIndiaAdvance(movie);
 const india=advanceBookingSummary(movie);
 const worldwide=movie.records.find(row=>row.metric==='advance_booking_gross' && row.territory==='worldwide' && row.scope==='cumulative' && row.language==='all' && row.currency==='INR');
 const checked=boxOfficeTimestamp(movie.source.advanceCheckAt);
 return <section aria-label="Ramayana INR advance bookings" className="space-y-4">
  <section className={`bo-card bo-section bo-inr-overview${available?'':' is-coming-soon'}`} aria-label="India and worldwide advance in INR">
   {!available && <BoxOfficeMovieIdentity movie={movie} status="India & worldwide advance · INR"/>}
   <div className="bo-market-heading"><span className="bo-market-tag"><IndianRupee size={13} aria-hidden="true"/>INR · Sacnilk</span><span className="bo-section-scope">All languages · Advance booking</span></div>
   {!available && <div className="bo-advance-soon" role="status"><span className="bo-advance-soon-icon"><Clock3 size={24} aria-hidden="true"/></span><h2>Coming soon</h2><p>Sacnilk hasn’t published Ramayana’s advance booking figures yet.</p></div>}
   <dl className="bo-inr-totals"><div><dt>India advance</dt><dd>{available?advanceGross(india.amount):'Coming soon'}</dd></div><div><dt>Worldwide advance</dt><dd>{worldwide?advanceGross(worldwide.amount):'Coming soon'}{worldwide && <small className="bo-section-scope mt-2 block">Last verified {boxOfficeTimestamp(worldwide.importedAt)}</small>}</dd></div></dl>
   {available && !worldwide && <p className="bo-empty mt-3">Worldwide INR figures will appear when Sacnilk publishes them.</p>}
   <p className="bo-section-scope mt-4">Checks every 3 hours · From 20 Oct, 7 am IST{checked?` · Last checked ${checked}`:''}</p>
   {movie.source.advanceCheckStatus==='failed' && <p role="status" className="bo-empty mt-2">Source check delayed · Automatic checks will continue.{available?' Saved figures are preserved.':''}</p>}
  </section>
  {available && children}
  <p className="bo-empty px-1"><a className="text-primary underline underline-offset-4" href={RAMAYANA_RELEASE_URL} target="_blank" rel="noopener noreferrer">Source: Sacnilk</a> · INR advances are separate from Boxoffy’s overseas estimates.</p>
 </section>;
}
