// Stable partitions keep each scheduled source read inside the serverless budget.
// The workflow must check every partition before announcing language success.
export const ADVANCE_BATCH_COUNT=3;
export function advanceBatchIndex(url){
 let hash=0;for(const char of String(url))hash=(Math.imul(hash,31)+char.charCodeAt(0))>>>0;
 return hash%ADVANCE_BATCH_COUNT;
}
export function inAdvanceBatch(movie,batch){return !batch || advanceBatchIndex(movie.source.advanceBookingUrl)===batch.index;}
