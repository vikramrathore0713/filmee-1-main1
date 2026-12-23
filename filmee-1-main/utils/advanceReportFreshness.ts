import {isKingIndia} from './kingAdvance.js';
import {hasPublishedCollections} from './boxOfficeCatalogView.js';
import {latestOverseasAdvance,freshOverseasAdvance,standaloneOverseas} from './overseasAdvance.js';
import type {AdvanceReport,AdvanceHeadline,BoxOfficeMovie} from '../services/boxOfficeService';
import {advanceFreshnessMs,hasRamayanaIndiaAdvance,isRamayanaIndia,selectRamayanaAdvance} from './ramayanaAdvance.js';

const observed=(report?:AdvanceReport|AdvanceHeadline)=>{
    const timestamp=report?.dataAsOf || (report && 'updatedAt' in report ? report.updatedAt : null) || report?.importedAt;
    return timestamp && Number.isFinite(Date.parse(timestamp)) ? Date.parse(timestamp) : 0;
};
const collectionRevision=(movie:BoxOfficeMovie)=>Date.parse(movie.source.collectionsUpdatedAt || movie.source.sourceUpdatedAt || movie.source.lastSuccessfulFetch) || 0;
const preferReleasedCollection=(old:BoxOfficeMovie,movie:BoxOfficeMovie)=>{
    // A later validated refresh may legitimately revise a figure downwards.
    // Prevent late cached responses from reversing a newer saved observation.
    const oldCheck=Date.parse(old.source.lastDetailSuccessfulFetch || old.source.lastSuccessfulFetch)||0;
    const newCheck=Date.parse(movie.source.lastDetailSuccessfulFetch || movie.source.lastSuccessfulFetch)||0;
    if(oldCheck!==newCheck)return newCheck>oldCheck?movie:old;
    const revision=collectionRevision(movie)-collectionRevision(old);if(revision)return revision>0?movie:old;
    return movie;
};

/** A successful HTTP fallback can still contain an older verified observation. */
export function keepNewerAdvanceReports(previous:BoxOfficeMovie[]|null,incoming:BoxOfficeMovie[]):BoxOfficeMovie[] {
    const before=new Map(previous?.map(movie=>[movie.source.id,movie]));
    return incoming.map(movie=>{
        const old=before.get(movie.source.id);
        if(old && isRamayanaIndia(movie) && old.source.canonicalUrl===movie.source.canonicalUrl && old.source.releaseDate===movie.source.releaseDate){
            if(!old.source.advanceOnly && movie.source.advanceOnly)return old;
            if(!movie.source.advanceOnly){
                if(!old.source.advanceOnly && hasPublishedCollections(old)){
                    return preferReleasedCollection(old,movie);
                }
                return movie;
            }
        }
        if(old && old.source.advanceOnly && movie.source.advanceOnly && isRamayanaIndia(movie) && hasRamayanaIndiaAdvance(old) && !hasRamayanaIndiaAdvance(movie) && old.source.canonicalUrl===movie.source.canonicalUrl && old.source.releaseDate===movie.source.releaseDate){
            const newerCheck=Date.parse(movie.source.advanceCheckAt || '')>Date.parse(old.source.advanceCheckAt || '');
            const source=newerCheck?{...old.source,advanceCheckAt:movie.source.advanceCheckAt,advanceNextCheckAt:movie.source.advanceNextCheckAt,advanceCheckStatus:movie.source.advanceCheckStatus}:old.source;
            return {...old,source,stale:source.advanceCheckStatus==='failed' || Date.now()-Date.parse(old.source.advanceFetchedAt || '')>=advanceFreshnessMs(old)};
        }
        // Late replies can contain the previous provider. Apply the same
        // scoped source-clock/gross policy used by the importer before replacing
        // the entire report bundle, including browser/PWA cached observations.
        if(old && old.source.advanceOnly && movie.source.advanceOnly && isRamayanaIndia(movie) && old.source.canonicalUrl===movie.source.canonicalUrl && old.source.releaseDate===movie.source.releaseDate && selectRamayanaAdvance(old,[movie])===old)return old;
        if(!old || old.source.advanceBookingUrl!==movie.source.advanceBookingUrl || old.source.releaseDate!==movie.source.releaseDate || old.source.canonicalUrl!==movie.source.canonicalUrl)return movie;
        // King's opening-day headline, PIC and gross without blocked seats
        // can update independently. Reject older observations for each clock.
        if(isKingIndia(movie) && movie.advanceReport && old.advanceReport){
            const primary=observed(old.advanceReport)>observed(movie.advanceReport)?old:movie;
            const prevPic=old.advanceReport.pic,nextPic=movie.advanceReport.pic;
            const prevFeed=old.advanceReport.picDays, nextFeed=movie.advanceReport.picDays;
            const picDays=prevFeed && (!nextFeed || Date.parse(prevFeed.dataAsOf)>Date.parse(nextFeed.dataAsOf)) ? prevFeed : nextFeed;
            const pic=picDays ? picDays.reports.find(row=>row.showDate===movie.source.releaseDate) : prevPic && (!nextPic || Date.parse(prevPic.dataAsOf)>Date.parse(nextPic.dataAsOf))?prevPic:nextPic;
            const previous=old.advanceReport.indiaWithoutBlocked, incoming=movie.advanceReport.indiaWithoutBlocked;
            const indiaWithoutBlocked=previous && (!incoming || Date.parse(previous.dataAsOf)>Date.parse(incoming.dataAsOf))?previous:incoming;
            const prevDays=old.advanceReport.kingDays,nextDays=movie.advanceReport.kingDays;
            const kingDays=prevDays && (!nextDays || Date.parse(prevDays.dataAsOf)>Date.parse(nextDays.dataAsOf))?prevDays:nextDays;
            const reports=[...(movie.advanceDayReports || []),...(old.advanceDayReports || [])];
            const advanceDayReports=kingDays?.days.flatMap(day=>reports.filter(report=>report.showDate===day.showDate)
                .sort((a,b)=>observed(b)-observed(a)).slice(0,1));
            return {...primary,advanceDayReports,advanceReport:{...primary.advanceReport!,pic,picDays,indiaWithoutBlocked,kingDays}};
        }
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

/** Advance clocks and collection import clocks both survive late cached replies. */
export function keepNewerBoxOfficeFigures(previous:BoxOfficeMovie[]|null,incoming:BoxOfficeMovie[]):BoxOfficeMovie[] {
    const before=new Map(previous?.map(movie=>[movie.source.id,movie]));
    return keepNewerAdvanceReports(previous,incoming).map(incomingMovie=>{
        const previousMovie=before.get(incomingMovie.source.id);
        const sameRelease=previousMovie?.source.canonicalUrl===incomingMovie.source.canonicalUrl && previousMovie?.source.releaseDate===incomingMovie.source.releaseDate;
        const overseas=sameRelease?latestOverseasAdvance(previousMovie?.overseasAdvance,incomingMovie.overseasAdvance):incomingMovie.overseasAdvance;
        // A late cached response must not turn a newer successful manual refresh
        // into a failure. Keep the selected observation's own success state.
        const selected=overseas && overseas!==incomingMovie.overseasAdvance?{...incomingMovie,overseasAdvance:overseas,overseasAdvanceUnavailable:!!previousMovie?.overseasAdvanceUnavailable}:incomingMovie;
        const movie=standaloneOverseas(selected)?{...selected,stale:!freshOverseasAdvance(selected),lastCheckedAt:selected.overseasAdvance!.fetchedAt}:selected;
        const old=before.get(movie.source.id);
        // The released Ramayana provider bundle was selected above by source
        // priority/revision. Provider-specific record IDs cannot be mixed back in.
        if(isRamayanaIndia(movie) && !movie.source.advanceOnly)return movie;
        if(!old || old.source.canonicalUrl!==movie.source.canonicalUrl || old.source.releaseDate!==movie.source.releaseDate)return movie;
        const records=new Map(old.records.map(record=>[record.id,record]));
        const sameTracker=old.source.advanceBookingUrl===movie.source.advanceBookingUrl;
        let retained=false;
        const merged=movie.records.map(record=>{
            const prior=records.get(record.id);
            if(record.metric==='advance_booking_gross' && !sameTracker)return record;
            if(prior && (Date.parse(prior.importedAt)||0)>(Date.parse(record.importedAt)||0)){retained=true;return prior;}
            return record;
        });
        // A cached response can predate an entirely new daily row, not only a
        // correction to an existing row. Keep that observation after a manual refresh.
        const incomingTime=Math.max(0,...movie.records.filter(row=>row.metric!=='advance_booking_gross').map(row=>Date.parse(row.importedAt)||0));
        const ids=new Set(merged.map(row=>row.id));
        for(const row of old.records)if(row.metric!=='advance_booking_gross' && !ids.has(row.id) && (Date.parse(row.importedAt)||0)>incomingTime){merged.push(row);retained=true;}
        const report=movie.advanceReport, prior=old.advanceReport;
        const full=report && prior?.dates && !report.dates && sameTracker
            ? {...prior,...Object.fromEntries(Object.entries(report).filter(([,value])=>value!==undefined)),...(observed(report)>observed(prior) ? {breakdownDataAsOf:prior.breakdownDataAsOf || prior.dataAsOf || prior.updatedAt || prior.importedAt} : {})} : report;
        return retained || full!==report ? {...movie,records:merged,...(full ? {advanceReport:full} : {}),stale:movie.stale || retained} : movie;
    });
}

export function boxOfficeObservationTime(movie:BoxOfficeMovie):number {
    if(movie.source.advanceOnly || (movie.source.releaseDate || '')>new Date().toISOString().slice(0,10))
        return Math.max(observed(movie.advanceHeadline),observed(movie.advanceReport),Date.parse(movie.advanceReport?.kingDays?.dataAsOf || '') || 0);
    const record=movie.records.find(row=>row.metric==='worldwide_gross' && row.scope==='cumulative' && row.language==='all');
    return Date.parse(record?.importedAt || movie.source.lastSuccessfulFetch) || 0;
}
