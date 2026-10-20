import React from 'react';
import {Clock3,IndianRupee} from 'lucide-react';
import type {BoxOfficeMovie} from '../services/boxOfficeService';
import {advanceBookingSummary} from '../services/boxOfficeService';
import {advanceGross} from './AdvanceBookingReport';
import {BoxOfficeMovieIdentity} from './BoxOfficeHero';
import {boxOfficeTimestamp} from '../utils/boxOfficeFreshness';
import {hasRamayanaIndiaAdvance} from '../utils/ramayanaAdvance.js';

export function RamayanaIndiaAdvance({movie,children}:{movie:BoxOfficeMovie;children:React.ReactNode}){
 const available=hasRamayanaIndiaAdvance(movie);
 const india=advanceBookingSummary(movie);
 const worldwide=movie.records.find(row=>row.metric==='advance_booking_gross' && row.territory==='worldwide' && row.scope==='cumulative' && row.language==='all' && row.currency==='INR');
 const checked=boxOfficeTimestamp(movie.source.advanceCheckAt);
 return <section aria-label="Ramayana INR advance bookings" className="space-y-4">
  <section className={`bo-card bo-section bo-inr-overview${available?'':' is-coming-soon'}`} aria-label="India and worldwide advance in INR">
   {!available && <BoxOfficeMovieIdentity movie={movie} status="India & worldwide advance · INR"/>}
   <div className="bo-market-heading"><span className="bo-market-tag"><IndianRupee size={13} aria-hidden="true"/>INR</span><span className="bo-section-scope">All languages · Advance booking</span></div>
   {!available && <div className="bo-advance-soon" role="status"><span className="bo-advance-soon-icon"><Clock3 size={24} aria-hidden="true"/></span><h2>Coming soon</h2><p>Ramayana’s advance booking figures aren’t available yet.</p></div>}
   <dl className="bo-inr-totals"><div><dt>India advance</dt><dd>{available?advanceGross(india.amount):'Coming soon'}</dd></div><div><dt>Worldwide advance</dt><dd>{worldwide?advanceGross(worldwide.amount):'Coming soon'}{worldwide && <small className="bo-section-scope mt-2 block">Last verified {boxOfficeTimestamp(worldwide.importedAt)}</small>}</dd></div></dl>
   {available && !worldwide && <p className="bo-empty mt-3">Worldwide INR figures will appear when available.</p>}
   <p className="bo-section-scope mt-4">Checks 10 am & 10 pm IST{checked?` · Last checked ${checked}`:''}</p>
   {movie.source.advanceCheckStatus==='failed' && <p role="status" className="bo-empty mt-2">Source check delayed · Automatic checks will continue.{available?' Saved figures are preserved.':''}</p>}
  </section>
  {available && children}
  <p className="bo-empty px-1">INR advances are separate from overseas estimates.</p>
 </section>;
}
