const endpoint=new URL(process.argv[2] || 'https://filmee-1-main1.vercel.app/api/box-office');
if(endpoint.protocol!=='https:')throw new Error('Expected HTTPS API');
for(const [id,language] of [['sacnilk-advance-Jailer_2_2025','Tamil'],['sacnilk-advance-Jailer_2_2025','Hindi'],['sacnilk-advance-Jailer_2_2025','Telugu'],['sacnilk-advance-Nayyi_Navelli_2026','Hindi']]){
 const url=new URL(endpoint);url.searchParams.set('language',language);url.searchParams.set('movie',id);url.searchParams.set('verify',(process.env.GITHUB_SHA || 'live')+'-'+Date.now());
 const start=performance.now();const response=await fetch(url,{signal:AbortSignal.timeout(10_000)});if(!response.ok)throw new Error(`Prepared read HTTP ${response.status}`);
 const data=await response.json();const movie=data.movies?.[0];const report=movie?.advanceReport;
 const expected=report?.dates?.map(day=>day.reportUrl).filter(Boolean) || [];
 if(movie?.storage!=='firestore' || movie.advanceReportStorage!=='firestore' || movie.advanceDayReportsStorage!=='firestore' || !data.refreshConfigured || !report?.dates?.length || !report.formats?.length || !report.cities?.length || !report.states?.length || movie.stale || movie.advanceReportUnavailable || movie.advanceDayReportsUnavailable || !expected.every(link=>movie.advanceDayReports?.some(day=>day.sourceUrl===link)))throw new Error(`${id} ${language}: complete fresh backend report is not ready`);
 console.log(JSON.stringify({id,language,storage:movie.storage,readMilliseconds:Math.round(performance.now()-start),showDates:report.dates.length,dateReports:movie.advanceDayReports.length,bookingFetchedAt:movie.source.advanceFetchedAt,liveGross:movie.advanceHeadline?.summary.gross,liveTickets:movie.advanceHeadline?.summary.tickets,liveShows:movie.advanceHeadline?.summary.shows,reportGross:report.summary.gross,reportObservedAt:report.dataAsOf || report.updatedAt}));
}
