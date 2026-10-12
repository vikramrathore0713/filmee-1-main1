import type {AdvanceReport,BoxOfficeMovie} from '../services/boxOfficeService';

const observed=(report?:AdvanceReport)=>{
    const timestamp=report?.dataAsOf || report?.updatedAt || report?.importedAt;
    return timestamp && Number.isFinite(Date.parse(timestamp)) ? Date.parse(timestamp) : 0;
};

/** A successful HTTP fallback can still contain an older verified observation. */
export function keepNewerAdvanceReports(previous:BoxOfficeMovie[]|null,incoming:BoxOfficeMovie[]):BoxOfficeMovie[] {
    const before=new Map(previous?.map(movie=>[movie.source.id,movie]));
    return incoming.map(movie=>{
        const old=before.get(movie.source.id);
        if(!old?.advanceReport || old.source.advanceBookingUrl!==movie.source.advanceBookingUrl || old.source.releaseDate!==movie.source.releaseDate)return movie;
        if(observed(old.advanceReport)<=observed(movie.advanceReport))return movie;
        return {...movie,advanceReport:old.advanceReport,advanceDayReports:old.advanceDayReports,
            records:[...movie.records.filter(record=>record.metric!=='advance_booking_gross'),...old.records.filter(record=>record.metric==='advance_booking_gross')],
            source:{...movie.source,lastSuccessfulFetch:old.source.lastSuccessfulFetch,lastDetailSuccessfulFetch:old.source.lastDetailSuccessfulFetch,sourceUpdatedAt:old.source.sourceUpdatedAt},
            stale:true,advanceReportUnavailable:true,advanceDayReportsUnavailable:true};
    });
}
