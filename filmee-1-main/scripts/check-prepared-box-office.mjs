const endpoint=new URL(process.argv[2] || 'https://filmee-1-main1.vercel.app/api/box-office');
if(endpoint.protocol!=='https:')throw new Error('Expected HTTPS API');
for(const language of ['Tamil','Hindi','Telugu']){
 const url=new URL(endpoint);url.searchParams.set('language',language);url.searchParams.set('movie','sacnilk-advance-Jailer_2_2025');url.searchParams.set('verify',process.env.GITHUB_SHA || String(Date.now()));
 const start=performance.now();const response=await fetch(url,{signal:AbortSignal.timeout(10_000)});if(!response.ok)throw new Error(`Prepared read HTTP ${response.status}`);
 const data=await response.json();const movie=data.movies?.[0];const report=movie?.advanceReport;
 if(movie?.storage!=='firestore' || movie.advanceReportStorage!=='firestore' || movie.advanceDayReportsStorage!=='firestore' || !data.refreshConfigured || !report?.dates?.length || !report.formats?.length || !report.cities?.length || !report.states?.length || !movie.advanceDayReports?.length)throw new Error(`${language}: complete backend report is not ready`);
 console.log(JSON.stringify({language,storage:movie.storage,readMilliseconds:Math.round(performance.now()-start),showDates:report.dates.length,dateReports:movie.advanceDayReports.length,bookingFetchedAt:movie.source.advanceFetchedAt}));
}
