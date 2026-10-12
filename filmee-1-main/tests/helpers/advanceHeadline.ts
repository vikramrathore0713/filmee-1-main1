import seed from '../../server/box-office/upcoming-snapshot.json' with {type:'json'};
import type {AdvanceHeadline,BoxOfficeMovie} from '../../services/boxOfficeService';

export function movieWithLiveHeadline():BoxOfficeMovie {
 const movie={...structuredClone(seed.movies[0]),stale:false,storage:'live-source'} as BoxOfficeMovie;
 const summary={...movie.advanceReport!.summary,gross:{value:22.0532969,withoutBlocked:19.62},tickets:{value:1174917,withoutBlocked:null},shows:10922,cinemas:null,cities:278};
 const headline:AdvanceHeadline={sourceUrl:movie.source.canonicalUrl,importedAt:'2026-10-12T12:35:00Z',dataAsOf:'2026-10-12T12:30:00Z',dateCount:3,summary,languageTotals:[{...summary,label:'Tamil',language:'tamil',gross:{value:20.9140088,withoutBlocked:null},tickets:{value:null,withoutBlocked:null},shows:null}]};
 return {...movie,advanceHeadline:headline,source:{...movie.source,sourceUpdatedAt:headline.dataAsOf}};
}
