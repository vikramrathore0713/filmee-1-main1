import React from 'react';
import {Clock3,IndianRupee} from 'lucide-react';
import type {BoxOfficeMovie} from '../services/boxOfficeService';
import {BoxOfficeMovieIdentity} from './BoxOfficeHero';
import {boxOfficeTimestamp} from '../utils/boxOfficeFreshness';
import {hasRamayanaIndiaAdvance} from '../utils/ramayanaAdvance.js';

export function RamayanaIndiaAdvance({movie,children}:{movie:BoxOfficeMovie;children:React.ReactNode}){
 const available=hasRamayanaIndiaAdvance(movie);
 if(available)return <>{children}</>;
 const checked=boxOfficeTimestamp(movie.source.advanceCheckAt);
 return <section aria-label="Ramayana INR advance bookings" className="space-y-4">
  <section className="bo-card bo-section bo-inr-overview is-coming-soon" aria-label="India advance availability">
   <BoxOfficeMovieIdentity movie={movie} status="India advance · INR"/>
   <div className="bo-market-heading"><span className="bo-market-tag"><IndianRupee size={13} aria-hidden="true"/>INR</span><span className="bo-section-scope">All languages · Advance booking</span></div>
   <div className="bo-advance-soon" role="status"><span className="bo-advance-soon-icon"><Clock3 size={24} aria-hidden="true"/></span><h2>Coming soon</h2><p>Ramayana’s advance booking figures aren’t available yet.</p></div>
   <p className="bo-section-scope mt-4">Checks every 30 minutes while viewed{checked?` · Last checked ${checked}`:''}</p>
   {movie.source.advanceCheckStatus==='failed' && <p role="status" className="bo-empty mt-2">Source check delayed · Automatic checks will continue.</p>}
  </section>
 </section>;
}
