import {reviewedTitleAlias} from './title-aliases.js';
export const MATCH_VERSION=3;
const empty=()=>({filmeeMovieId:null,tmdbId:null,posterPath:null});
export const normalize=value=>String(value||'').normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu,'$1').toLowerCase().replace(/&/g,' and ').replace(/[’']/g,'').replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim().replace(/\s+/g,' ');
function cleaned(value){return String(value||'').replace(/\(([^)]*)\)/g,(full,label)=>/^(?:(?:hindi|tamil|telugu|kannada|malayalam|english|odia|dubbed|4dx|imax|dolby|cinema|2d|3d)\s*)+$/i.test(label.trim())?'':full).replace(/\s+the movie$/i,'').trim();}
function forms(title){const clean=cleaned(title);const options=[clean];const [prefix,...rest]=clean.split(':');const subtitle=rest.join(':').trim();if(/^[A-Z]{2,5}$/.test(prefix.trim()) && normalize(subtitle).split(' ').map(word=>word[0]).join('')===normalize(prefix))options.push(subtitle);if(/\([^)]*\d+[^)]*\)/.test(clean)&&normalize(clean.replace(/\([^)]*\)/g,'')).length>=12)options.push(clean.replace(/\([^)]*\)/g,''));return options;}
// This relation is only a candidate for matching. Dates/credits below must
// corroborate it; a shared franchise word never establishes identity alone.
export function extendedTitle(left,right,year){
 const trim=value=>normalize(cleaned(value).replace(new RegExp(`\\s*\\(${year}\\)\\s*$`),'')).replace(new RegExp(`\\s+${year}$`),'');
 const a=trim(left),b=trim(right);if(!a || !b)return false;
 if(a===b)return normalize(cleaned(left))!==normalize(cleaned(right));
 const short=a.length<b.length?a:b,long=a.length<b.length?b:a;
 if(short.length<6 || !long.startsWith(short+' '))return false;
 // Extra release-year labels are harmless; sequel/chapter numbers are not.
 if(JSON.stringify(a.match(/\d+/g)||[])!==JSON.stringify(b.match(/\d+/g)||[]))return false;
 const words=short.split(' ').filter(word=>!['a','an','the','of','and','to','in'].includes(word));
 return words.length>=2 || words.length===1 && short===words[0] && short.length>=6;
}
function distance(a,b){const row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let old=row[0];row[0]=i;for(let j=1;j<=b.length;j++){const prev=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,old+(a[i-1]===b[j-1]?0:1));old=prev;}}return row[b.length];}
export function titleSimilarity(left,right){
 let best=0;
 for(const l of forms(left))for(const r of forms(right)){
  const a=normalize(l),b=normalize(r);if(!a||!b)continue;if(a===b){best=1;continue;}
  // A missing sequel number is safe only when franchise AND subtitle agree.
  const [lp,...ls]=l.split(/[:–—]/),[rp,...rs]=r.split(/[:–—]/);
  if(ls.length&&rs.length&&(!/\d/.test(lp)||!/\d/.test(rp))&&normalize(ls.join(' '))===normalize(rs.join(' '))&&normalize(lp).replace(/\s+(?:part\s+|chapter\s+)?\d+$/,'')===normalize(rp).replace(/\s+(?:part\s+|chapter\s+)?\d+$/,'')){best=Math.max(best,.99);continue;}
  if(JSON.stringify(a.match(/\d+/g)||[])!==JSON.stringify(b.match(/\d+/g)||[]))continue;
  const meaningful=value=>value.split(' ').filter(word=>!['a','an','the','of','and','to','in'].includes(word));
  const aw=meaningful(a),bw=meaningful(b),shorter=aw.length<=bw.length?aw:bw,longer=aw.length>bw.length?aw:bw;
  if(shorter.length>=4 && longer.length-shorter.length<=3 && shorter[0]===longer[0] && shorter.every(word=>longer.includes(word)))best=Math.max(best,.93);
  const edits=distance(a,b),length=Math.max(a.length,b.length);
  if(edits<=2 && length>=8)best=Math.max(best,1-edits/length);
  // A source may carry an extra subtitle; retain the complete numbered main title.
  for(const [main,other,hasSubtitle] of [[normalize(lp),b,ls.length],[normalize(rp),a,rs.length]])if(hasSubtitle&&main===other&&main.length>=12&&main.split(' ').length>=3)best=Math.max(best,.94);
 }
 return best;
}
const daysApart=(a,b)=>a&&b?Math.abs(Date.parse(a)-Date.parse(b))/86400000:Infinity;
export function candidateEvidence(source,candidate){
 const reviewed=reviewedTitleAlias(source);
 const aliases=[candidate.title,candidate.original_title,...(candidate.alternative_titles?.titles||[]).map(t=>t.title)];
 const similarity=Math.max(0,...aliases.map(t=>titleSimilarity(source.verifiedTitle,t)),reviewed?.tmdbId===candidate.id ? titleSimilarity(reviewed.filmeeTitle,candidate.title) : 0);
 const extended=aliases.some(title=>extendedTitle(source.verifiedTitle,title,source.releaseYear));
 if(similarity<.88 && !extended || !candidate.id)return null;
 const globalDate=candidate.release_date?.slice(0,10)||null;
 const indiaDates=(candidate.release_dates?.results||[]).filter(r=>r.iso_3166_1==='IN').flatMap(r=>r.release_dates||[]).map(r=>r.release_date?.slice(0,10)).filter(Boolean);
 const releaseYear=String(source.releaseYear),sameYear=globalDate?.startsWith(releaseYear+'-'),indiaDate=indiaDates.find(d=>d===source.releaseDate)||null;
 const known=source.identityEvidence||{};
 const directorNames=(candidate.credits?.crew||[]).filter(p=>p.job==='Director').map(p=>normalize(p.name));
 const director=!!known.director&&directorNames.includes(normalize(known.director));
 const castNames=new Set((candidate.credits?.cast||[]).map(p=>normalize(p.name)));
 const cast=(known.cast||[]).filter(name=>castNames.has(normalize(name))).length;
 const exactDate=!!source.releaseDate && globalDate===source.releaseDate;
 const nearbyIndia=indiaDates.find(d=>daysApart(d,source.releaseDate)<=2)||null;
 const nearbyDate=nearbyIndia || (daysApart(globalDate,source.releaseDate)<=2?globalDate:null);
 const reissue=/\b(?:encore|re[\s-]?release|reissue|anniversary)\b/i.test(source.verifiedTitle);
 const short=normalize(cleaned(source.verifiedTitle)).length<8;
 let method=null;
 if(reviewed?.tmdbId===candidate.id){if(!sameYear || !(exactDate || indiaDate) || !director || cast<2)return null;method='reviewed-title-alias-and-credits';}
 else if(extended && nearbyDate)method='extended-title-and-nearby-release';
 else if(extended && reissue && globalDate && globalDate<source.releaseDate && cast>=3)method='reissue-title-and-cast';
 else if(indiaDate && (similarity>=.94 || similarity>=.92 && director && cast>=1))method='title-and-india-release';
 else if(sameYear && exactDate && similarity>=.94)method='title-and-release';
 else if(sameYear && source.releaseDate && daysApart(globalDate,source.releaseDate)<=14 && similarity>=.92 && (director||cast>=2))method='title-release-and-credits';
 else if(similarity===1 && nearbyDate)method='title-and-nearby-release';
 else if(sameYear && similarity>=.94 && director && cast>=2)method='title-year-director-and-cast';
 else if(sameYear && similarity>=.92 && director && cast>=1 && normalize(cleaned(source.verifiedTitle)).split(' ').length>=4)method='extended-title-year-director-and-cast';
 else if(source.releaseDate?.startsWith(releaseYear+'-01') && globalDate?.startsWith(String(Number(releaseYear)-1)+'-12') && daysApart(globalDate,source.releaseDate)<=45 && similarity>=.94 && director && cast>=2)method='title-cross-year-release-and-credits';
 // Short approximate names need stronger credits, even on a shared release date.
 if(short && similarity<1 && method!=='extended-title-and-nearby-release' && !(director&&cast>=2))return null;
 if(!method)return null;
 return {method,titleSimilarity:similarity,sourceReleaseDate:source.releaseDate||null,tmdbReleaseDate:globalDate,indiaReleaseDate:indiaDate || nearbyIndia,sharedDirector:director,sharedCast:cast};
}
function queries(title){const clean=cleaned(title),base=clean.replace(/\([^)]*\)/g,'').trim();const root=base.split(/[:–—]| - /)[0].trim();return [...new Set([...forms(title),base,root])].filter(Boolean).slice(0,3);}
export async function matchMovie(source,signal,fetcher=fetch){
 const key=process.env.TMDB_KEY||process.env.TMDB_API_KEY;if(!key)return empty();
 const deadline=signal?AbortSignal.any([signal,AbortSignal.timeout(12000)]):AbortSignal.timeout(12000);
 async function request(path,params={}){const url=new URL('https://api.themoviedb.org/3'+path);url.searchParams.set('api_key',key);for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));const r=await fetcher(url,{signal:AbortSignal.any([deadline,AbortSignal.timeout(5000)])});if(!r.ok)throw new Error('TMDB match unavailable');return r.json();}
 const seen=new Set();const verified=[];
 const reviewed=reviewedTitleAlias(source);
 const attempts=[...(reviewed ? [reviewed.filmeeTitle] : []),...queries(source.verifiedTitle)].map(query=>({query,year:source.releaseYear}));for(const query of queries(source.verifiedTitle))attempts.push({query});
 for(const params of attempts){
  const data=await request('/search/movie',params);
  const candidates=(data.results||[]).filter(c=>!seen.has(c.id)&&(reviewed?.tmdbId===c.id || Math.max(titleSimilarity(source.verifiedTitle,c.title),titleSimilarity(source.verifiedTitle,c.original_title))>=.88 || [c.title,c.original_title].some(title=>extendedTitle(source.verifiedTitle,title,source.releaseYear)))).sort((a,b)=>titleSimilarity(source.verifiedTitle,b.title)-titleSimilarity(source.verifiedTitle,a.title)).slice(0,3);
  for(const c of candidates){seen.add(c.id);let evidence=candidateEvidence(source,c);let record=c;
   // Release calendars, alternative titles and credits corroborate fuzzy names.
   if(!evidence || evidence.titleSimilarity<1){record=await request(`/movie/${c.id}`,{append_to_response:'release_dates,credits,alternative_titles'});evidence=candidateEvidence(source,record);}
   if(evidence)verified.push({record,evidence});
  }
  if(verified.length)break;
 }
 const unique=[...new Map(verified.map(v=>[v.record.id,v])).values()];
 if(unique.length!==1)return empty();const {record,evidence}=unique[0];
 return {filmeeMovieId:String(record.id),tmdbId:record.id,posterPath:record.poster_path||null,filmeeTitle:/\b(?:encore|re[\s-]?release|reissue|anniversary)\b/i.test(source.verifiedTitle) ? source.verifiedTitle : record.title,matchVersion:MATCH_VERSION,matchCheckedAt:new Date().toISOString(),matchEvidence:evidence};
}
