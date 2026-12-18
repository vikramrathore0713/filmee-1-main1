import {isKingIndia} from '../utils/kingAdvance.js';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Film } from 'lucide-react';
import { boxOfficeTitle, type BoxOfficeMovie } from '../services/boxOfficeService';
import {useBoxOfficeArtwork} from '../hooks/useBoxOfficeArtwork';
import { boxOfficeTimestamp } from '../utils/boxOfficeFreshness';

export function BoxOfficeMovieIdentity({ movie, language, artworkLanguage, status }: { movie: BoxOfficeMovie; language?: string; artworkLanguage?: string; status: string }) {
    const {posterPath,filmeeMovieId,posterRef}=useBoxOfficeArtwork(movie,artworkLanguage || language);
    const [failed, setFailed] = useState(false);
    useEffect(()=>setFailed(false),[posterPath]);
    const date = movie.source.releaseDate
        ? new Date(`${movie.source.releaseDate.slice(0, 10)}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
        : movie.source.releaseYear ? String(movie.source.releaseYear) : 'Release date unavailable';
    const body = <>
        <div ref={posterRef} className="bo-hero-poster">
            {posterPath && !failed
                ? <img src={`https://image.tmdb.org/t/p/w342${posterPath}`} alt={`${boxOfficeTitle(movie)} poster`} onError={() => setFailed(true)} />
                : <Film aria-label={isKingIndia(movie)?undefined:"Poster unavailable"} aria-hidden={isKingIndia(movie)||undefined} size={28}/>}
        </div>
        <div className="min-w-0 flex-1">
            <h2 className="bo-movie-title">{boxOfficeTitle(movie)}</h2>
            <p className="bo-movie-meta">{date}{language ? ` · ${language}` : ''}</p>
            <p className="bo-movie-status">{status}</p>
        </div>
        {filmeeMovieId && <ChevronRight className="bo-identity-arrow" size={18} aria-hidden="true"/>}
    </>;
    return filmeeMovieId
        ? <Link className="bo-movie-identity" data-poster-pressable to={`/movie/${filmeeMovieId}`} aria-label={`Open movie details for ${boxOfficeTitle(movie)}`}>{body}</Link>
        : <div className="bo-movie-identity">{body}</div>;
}

export function BoxOfficeHero({ movie, language, artworkLanguage, status, label, amount, comparison, metrics, scope, observedAt, delayed = false, ariaLabel }: {
    movie: BoxOfficeMovie; language?: string; artworkLanguage?: string; status: string; label: React.ReactNode; amount: string; comparison?: React.ReactNode;
    metrics: { label: string; value: string; displayValue?: string; note?: string }[]; scope: string; observedAt?: string | null; delayed?: boolean; ariaLabel?:string;
}) {
    const timestamp = boxOfficeTimestamp(observedAt);
    const advance = status === 'Advance booking';
    const overseas = status === 'Overseas advance booking' || status === 'Worldwide advance booking';
    const freshnessLabel = overseas ? 'Filmee checked' : advance ? (delayed ? 'Last verified' : 'Updated') : (delayed ? 'Last fetched' : 'Filmee fetched');
    return <section className="bo-card bo-hero" aria-label={ariaLabel || (status === 'Advance booking' ? 'Advance booking summary' : 'Collection summary')}>
        <BoxOfficeMovieIdentity movie={movie} language={language} artworkLanguage={artworkLanguage} status={status}/>
        <div className="bo-hero-total">
            <p className="bo-eyebrow">{label}</p>
            {comparison ?? <p className="bo-headline" data-box-office-headline>{amount}</p>}
        </div>
        {metrics.length > 0 && <dl className="bo-headline-metrics">{metrics.map(metric => <div key={metric.label} title={metric.note}>
            <dt>{metric.label}</dt><dd>{metric.displayValue && metric.displayValue !== metric.value ? <><abbr title={metric.value} aria-hidden="true">{metric.displayValue}</abbr><span className="sr-only">{metric.value}</span></> : metric.value}</dd>
        </div>)}</dl>}
        <div className="bo-hero-foot"><span>{scope}</span>{timestamp && <span className={`bo-freshness ${delayed ? 'is-delayed' : ''}`} title={`${overseas ? 'Filmee checked overseas presales' : advance ? 'Source observation' : 'Filmee fetched the collection figures'}: ${new Date(observedAt!).toISOString()}`}><span aria-hidden="true"/>{freshnessLabel} {timestamp}</span>}</div>
    </section>;
}
