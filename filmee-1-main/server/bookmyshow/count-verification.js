import {publishedInterestCount,bookMyShowMovieUrl} from '../../utils/bookMyShow.js';
import {LookupError} from './errors.js';

export function interestCountFailure(before,listing){
 const count=publishedInterestCount(listing.publishedCount);
 if(count===null)return 'source_count_invalid';
 if(before===null)return null;
 if(count<before)return 'source_count_decrease';
 if(count<=Math.max(before*2,before+100000))return null;
 const proof=listing.countConfirmation;
 const first=bookMyShowMovieUrl(listing.sourceUrl),second=bookMyShowMovieUrl(proof?.sourceUrl);
 if(!first||!second||first.split('/').pop()!==listing.eventId||!Number.isFinite(Date.parse(listing.checkedAt))||new URL(first).pathname.split('/')[2]===new URL(second).pathname.split('/')[2]||second.split('/').pop()!==listing.eventId
  ||publishedInterestCount(proof.publishedCount)!==count||!Number.isFinite(Date.parse(proof.checkedAt))
  ||Math.abs(Date.parse(proof.checkedAt)-Date.parse(listing.checkedAt))>120000)return 'source_count_abnormal_increase';
 return null;
}

// Only a verified increase triggers one independent regional detail read.
// Identity, release, credits and interested-count parsing run on both pages.
export async function confirmInterestIncrease(listing,previous,readListing){
 const before=publishedInterestCount(previous?.publishedCount);
 if(interestCountFailure(before,listing)!=='source_count_abnormal_increase')return listing;
 const url=new URL(listing.sourceUrl),parts=url.pathname.split('/');
 parts[2]=parts[2]==='mumbai'?'chennai':'mumbai';url.pathname=parts.join('/');
 const confirmation=await readListing(url.href);
 if(confirmation.eventId!==listing.eventId||confirmation.releaseDate!==listing.releaseDate
  ||publishedInterestCount(confirmation.publishedCount)!==publishedInterestCount(listing.publishedCount))throw new LookupError('source_count_abnormal_increase');
 const next={...listing,countConfirmation:{sourceUrl:confirmation.sourceUrl,publishedCount:confirmation.publishedCount,checkedAt:confirmation.checkedAt}};
 const failure=interestCountFailure(before,next);if(failure)throw new LookupError(failure);
 return next;
}
