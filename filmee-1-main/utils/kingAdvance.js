// Separate report identities keep cache entries, amounts and refresh clocks independent.
export const KING_INDIA_ID='india-king-1145110';
export const isKingIndia=movie=>movie?.source?.id===KING_INDIA_ID;

export function kingNextDay(movie,today){
 if(!isKingIndia(movie)||today<movie.source.releaseDate)return undefined;
 const tomorrow=new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
 return movie.advanceReport?.kingDays?.days.find(row=>row.showDate===tomorrow);
}
