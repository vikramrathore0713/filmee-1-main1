import type {AdvanceReport,AdvanceHeadline,BoxOfficeMovie} from '../services/boxOfficeService';

const observed=(report?:AdvanceReport|AdvanceHeadline)=>{
    const timestamp=report?.dataAsOf || (report && 'updatedAt' in report ? report.updatedAt : null) || report?.importedAt;
    return timestamp && Number.isFinite(Date.parse(timestamp)) ? Date.parse(timestamp) : 0;
};

/** A successful HTTP fallback can still contain an older verified observation. */
export function keepNewerAdvanceReports(previous:BoxOfficeMovie[]|null,incoming:BoxOfficeMovie[]):BoxOfficeMovie[] {
    const before=new Map(previous?.map(movie=>[movie.source.id,movie]));
    return incoming.map(movie=>{
        const old=before.get(movie.source.id);
        if(!old || old.source.advanceBookingUrl!==movie.source.advanceBookingUrl || old.source.releaseDate!==movie.source.releaseDate)return movie;
        const keepHeadline=!!old.advanceHeadline && observed(old.advanceHeadline)>observed(movie.advanceHeadline);
        const next=keepHeadline ? {...movie,advanceHeadline:old.advanceHeadline,stale:true} : movie;
        if(!old.advanceReport || observed(old.advanceReport)<=observed(movie.advanceReport))return next;
        const newestHeadline=next.advanceHeadline;
        const headerNewer=!!newestHeadline && observed(newestHeadline)>observed(old.advanceReport);
        return {...next,advanceReport:old.advanceReport,advanceDayReports:old.advanceDayReports,
            records:[...movie.records.filter(record=>record.metric!=='advance_booking_gross'),...old.records.filter(record=>record.metric==='advance_booking_gross')],
            source:{...movie.source,lastSuccessfulFetch:headerNewer?newestHeadline.importedAt:old.source.lastSuccessfulFetch,lastDetailSuccessfulFetch:old.source.lastDetailSuccessfulFetch,sourceUpdatedAt:headerNewer?newestHeadline.dataAsOf:old.source.sourceUpdatedAt},
            stale:true,advanceReportUnavailable:true,advanceDayReportsUnavailable:true};
    });
}
