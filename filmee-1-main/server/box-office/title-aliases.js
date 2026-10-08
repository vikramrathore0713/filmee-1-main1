// Reviewed against release date, director and cast. Keep aliases source-specific.
const vvaan={sourceMovieId:'12059',releaseYear:2026,tmdbId:1384514,filmeeTitle:'The Vvaan'};
export function reviewedTitleAlias(source){
 const title=String(source.verifiedTitle||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 return source.sourceMovieId===vvaan.sourceMovieId && source.releaseYear===vvaan.releaseYear && ['vvanforceoftheforrest','vvanforceoftheforest','thevvaan'].includes(title) ? vvaan : null;
}
