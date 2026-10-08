function embeddedJson(html,name) {
 const match=html.match(new RegExp(`const ${name} = ([^\\n]+);`));
 if(!match) throw new Error(`Advance source layout changed: ${name}`);
 return JSON.parse(match[1]);
}
export function parseAdvance(html,sourceUrl,importedAt,source) {
 const film=embeddedJson(html,'FILM');const dates=embeddedJson(html,'DATES');
 if(film.name!==source.verifiedTitle || !film.release.includes('2026') || !Array.isArray(dates)) throw new Error('Advance source movie not verified');
 const release=new Date(film.release.replace(/^\w+ /,'')+' 12:00:00 UTC');
 if(Number.isNaN(+release) || release.toISOString().slice(0,10)!==source.releaseDate) throw new Error('Advance source release date mismatch');
 return dates.map(d=>{
  if(!/^2026-\d{2}-\d{2}$/.test(d.sd) || !Number.isFinite(d.gross) || d.gross<0) throw new Error('Advance figure invalid');
  const releaseDay=d.label.match(/^Day (\d+)$/)?.[1];
  const checkedNumber=(n,max=Infinity)=>n==null ? null : Number.isFinite(n) && n>=0 && n<=max ? n : (()=>{throw new Error('Advance observation invalid');})();
  return {id:['sacnilk',source.sourceMovieId || source.id,d.sd,'India',String(film.lang || 'all').toLowerCase(),'advance_booking_gross','daily'].join('|'),movieId:source.id,collectionDate:d.sd,reportingPeriod:d.sd,releaseDay:releaseDay ? Number(releaseDay) : null,periodLabel:d.label,territory:'India',language:String(film.lang || 'all').toLowerCase(),currency:'INR',metric:'advance_booking_gross',scope:'daily',amount:d.gross,unit:'crore',status:d.final===true ? 'final' : null,sourceStatus:d.status || null,occupancyPercent:checkedNumber(d.occ,100),tickets:checkedNumber(d.tickets),shows:checkedNumber(d.shows),sourceUrl,importedAt};
 });
}
