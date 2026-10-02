import {
    collection,
    doc,
    documentId,
    getDoc,
    getDocs,
    limit,
    query,
    where,
} from 'firebase/firestore';
import { db } from '../src/firebase';
import { TMDB_BACKDROP_BASE, TMDB_IMAGE_BASE } from '../mockDb';
import type {
    AuditoriumCapabilities,
    CinemaScreening,
    EnrichedScreening,
    ExperienceCatalogMovie,
    MovieExperienceData,
    MoviePresentation,
    TechnicalSourceRecord,
    Theater,
    VerifiedWeeklyPresentation,
    WeeklyExperienceCatalog,
    WeeklyExperienceMovie,
    WeeklyExperienceSnapshot,
} from '../types/experience';
import { buildFormatRecommendations, getScreeningCompatibilityReason } from '../utils/experienceRecommendations';
import { fetchTMDB } from './tmdbService';

const PRESENTATIONS_COLLECTION = 'movie_presentations';

type ExperienceSnapshot = {
    generatedAt: string;
    presentations: MoviePresentation[];
    sourceRecords: TechnicalSourceRecord[];
};

const EMPTY_SNAPSHOT: ExperienceSnapshot = {
    generatedAt: '',
    presentations: [],
    sourceRecords: [],
};

let snapshotPromise: Promise<ExperienceSnapshot> | null = null;
let weeklySnapshotPromise: Promise<WeeklyExperienceSnapshot> | null = null;

const toCalendarDate = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const fromCalendarDate = (value: string): Date => {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
};

export function getTheatricalWeek(referenceDate = new Date()): { weekStart: string; weekEnd: string } {
    const current = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
    const daysSinceFriday = (current.getDay() + 2) % 7;
    current.setDate(current.getDate() - daysSinceFriday);
    const end = new Date(current);
    end.setDate(end.getDate() + 6);
    return { weekStart: toCalendarDate(current), weekEnd: toCalendarDate(end) };
}

export function formatTheatricalWeekRange(weekStart: string, weekEnd: string, locale = 'en-US'): string {
    const start = fromCalendarDate(weekStart);
    const end = fromCalendarDate(weekEnd);
    const month = new Intl.DateTimeFormat(locale, { month: 'short' });
    const startLabel = `${month.format(start)} ${start.getDate()}`;
    const endLabel = `${month.format(end)} ${end.getDate()}`;
    return `${startLabel} — ${endLabel}`.toUpperCase();
}

export function deriveBookingRecommendation(presentation: VerifiedWeeklyPresentation): { label: string; instruction: string } {
    const verifiedFormats = [
        presentation.imaxPresentation,
        presentation.filmPresentation,
        ...(presentation.otherVerifiedFormats || []),
    ]
        .filter(Boolean)
        .map((value) => String(value).trim().toLowerCase())
        .filter((value) => !/^(?:no|none|n\/a|not verified|unverified|unavailable)(?:\b|$)/.test(value));

    if (verifiedFormats.some((value) => value.includes('imax 70mm') || value.includes('imax 70 mm'))) {
        return {
            label: 'IMAX 70mm',
            instruction: 'Look for “IMAX 70mm” when choosing a showing.',
        };
    }
    if (verifiedFormats.some((value) => value.includes('imax'))) {
        return {
            label: 'IMAX',
            instruction: 'Look for “IMAX” when choosing a showing.',
        };
    }
    if (presentation.audioFormats.some((format) => /atmos/i.test(format))) {
        return {
            label: 'Dolby Atmos',
            instruction: 'Look for a showing labeled “Dolby Atmos.” Dolby Cinema is not implied unless it is listed separately.',
        };
    }

    const resolutionNote = /^4k$/i.test(presentation.resolution?.trim() || '')
        ? ' If the cinema explicitly lists 4K projection, prefer it.'
        : '';
    return {
        label: 'Standard 2D',
        instruction: `Choose a standard 2D showing.${resolutionNote} No separately bookable premium format is currently verified.`,
    };
}

const preferredAudioSummary = (audioFormats: string[]): string | undefined => (
    audioFormats.find((format) => /atmos/i.test(format)) || audioFormats[audioFormats.length - 1]
);

export function buildDcpSummary(presentation: VerifiedWeeklyPresentation): string {
    return [presentation.resolution, presentation.aspectRatio, preferredAudioSummary(presentation.audioFormats)]
        .filter(Boolean)
        .join(' • ');
}

const getWeeklySnapshot = (): Promise<WeeklyExperienceSnapshot> => {
    if (!weeklySnapshotPromise) {
        weeklySnapshotPromise = fetch('/experience_weekly_snapshot.json', { cache: 'no-cache' })
            .then((response) => {
                if (!response.ok) throw new Error(`Weekly experience snapshot unavailable: ${response.status}`);
                return response.json();
            })
            .then((snapshot: WeeklyExperienceSnapshot) => ({
                generatedAt: snapshot.generatedAt || '',
                movies: Array.isArray(snapshot.movies) ? snapshot.movies : [],
            }))
            .catch((error) => {
                // A temporary outage must not hide eligible movies for the rest
                // of the session or turn a failed request into an empty catalog.
                weeklySnapshotPromise = null;
                throw error;
            });
    }
    return weeklySnapshotPromise;
};

export async function getWeeklyExperienceCatalog(
    signal?: AbortSignal,
    referenceDate = new Date(),
): Promise<WeeklyExperienceCatalog> {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const { weekStart, weekEnd } = getTheatricalWeek(referenceDate);
    const snapshot = await getWeeklySnapshot();
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    const movies: WeeklyExperienceMovie[] = snapshot.movies
        .filter((movie) => movie.theatricalWeekStart === weekStart && movie.presentationData?.source?.verifiedAt)
        .map((movie) => ({
            ...movie,
            poster: movie.posterPath ? `${TMDB_IMAGE_BASE}${movie.posterPath}` : undefined,
            backdrop: movie.backdropPath ? `${TMDB_BACKDROP_BASE}${movie.backdropPath}` : undefined,
            recommendation: deriveBookingRecommendation(movie.presentationData),
            dcpSummary: buildDcpSummary(movie.presentationData),
        }));

    return { weekStart, weekEnd, movies };
}

/** Use the same current, verified catalog as the Home Experience guide. */
export async function getWeeklyExperienceMovie(
    movieId: string,
    signal?: AbortSignal,
    referenceDate = new Date(),
): Promise<WeeklyExperienceMovie | null> {
    const catalog = await getWeeklyExperienceCatalog(signal, referenceDate);
    return catalog.movies.find((movie) => String(movie.id) === String(movieId)) || null;
}

const getStaticSnapshot = (): Promise<ExperienceSnapshot> => {
    if (!snapshotPromise) {
        snapshotPromise = fetch('/experience_snapshot.json', { cache: 'force-cache' })
            .then((response) => {
                if (!response.ok) throw new Error(`Experience snapshot unavailable: ${response.status}`);
                return response.json();
            })
            .then((snapshot: ExperienceSnapshot) => ({
                generatedAt: snapshot.generatedAt || '',
                presentations: Array.isArray(snapshot.presentations) ? snapshot.presentations : [],
                sourceRecords: Array.isArray(snapshot.sourceRecords) ? snapshot.sourceRecords : [],
            }))
            .catch(() => EMPTY_SNAPSHOT);
    }
    return snapshotPromise;
};

const withId = <T>(snapshot: { id: string; data: () => unknown }): T => ({
    ...(snapshot.data() as object),
    id: snapshot.id,
} as T);

const chunks = <T>(items: T[], size: number): T[][] => {
    const result: T[][] = [];
    for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
    return result;
};

const isUnavailableCollection = (error: unknown): boolean => {
    const code = (error as { code?: string } | null)?.code || '';
    return code === 'permission-denied' || code === 'failed-precondition';
};

async function getPresentationsForMovieIds(movieIds: string[]): Promise<Map<string, MoviePresentation>> {
    if (movieIds.length === 0) return new Map();
    const snapshot = await getStaticSnapshot();
    const requestedIds = new Set(movieIds.map(String));
    const snapshotPresentations = snapshot.presentations.filter((presentation) => requestedIds.has(String(presentation.movieId)));
    try {
        const snapshots = await Promise.all(chunks([...new Set(movieIds)], 30).map((group) => (
            getDocs(query(collection(db, PRESENTATIONS_COLLECTION), where('movieId', 'in', group)))
        )));
        const presentations = snapshots.flatMap((snapshot) => snapshot.docs.map((item) => withId<MoviePresentation>(item)));
        return new Map(
            [...snapshotPresentations, ...presentations]
                .map((presentation) => [String(presentation.movieId), presentation]),
        );
    } catch (error) {
        if (isUnavailableCollection(error)) {
            return new Map(snapshotPresentations.map((presentation) => [String(presentation.movieId), presentation]));
        }
        throw error;
    }
}

const mapCatalogMovies = (
    rawMovies: any[],
    presentations: Map<string, MoviePresentation>,
    bucket: 'now_playing' | 'coming_soon',
): ExperienceCatalogMovie[] => rawMovies.flatMap((movie) => {
    const presentation = presentations.get(String(movie.id));
    if (!presentation) return [];
    if (presentation.listingStatus && presentation.listingStatus !== bucket) return [];
    const recommendation = buildFormatRecommendations(presentation)[0];
    if (!recommendation) return [];
    return [{
        id: String(movie.id),
        title: movie.title || presentation.movieTitle || 'Untitled',
        poster: movie.poster_path ? `${TMDB_IMAGE_BASE}${movie.poster_path}` : presentation.moviePoster,
        backdrop: movie.backdrop_path ? `${TMDB_BACKDROP_BASE}${movie.backdrop_path}` : undefined,
        releaseDate: movie.release_date || presentation.releaseDate,
        presentation,
        recommendation,
    }];
});

export async function getExperienceCatalog(signal?: AbortSignal): Promise<{
    nowPlaying: ExperienceCatalogMovie[];
    comingSoon: ExperienceCatalogMovie[];
}> {
    const [nowPlayingData, upcomingData] = await Promise.all([
        fetchTMDB('/movie/now_playing', { page: '1' }, signal),
        fetchTMDB('/movie/upcoming', { page: '1' }, signal),
    ]);
    const nowPlayingRaw = (nowPlayingData.results || []).slice(0, 20);
    const upcomingRaw = (upcomingData.results || []).slice(0, 20);
    const presentations = await getPresentationsForMovieIds(
        [...nowPlayingRaw, ...upcomingRaw].map((movie) => String(movie.id)),
    );

    return {
        nowPlaying: mapCatalogMovies(nowPlayingRaw, presentations, 'now_playing'),
        comingSoon: mapCatalogMovies(upcomingRaw, presentations, 'coming_soon'),
    };
}

async function getPresentation(movieId: string): Promise<MoviePresentation | null> {
    const snapshot = await getStaticSnapshot();
    const snapshotPresentation = snapshot.presentations.find((item) => String(item.movieId) === String(movieId)) || null;
    try {
        const deterministic = await getDoc(doc(db, PRESENTATIONS_COLLECTION, `movie_${movieId}`));
        if (deterministic.exists()) return withId<MoviePresentation>(deterministic);

        const fallback = await getDocs(query(
            collection(db, PRESENTATIONS_COLLECTION),
            where('movieId', '==', movieId),
            limit(1),
        ));
        return fallback.empty ? snapshotPresentation : withId<MoviePresentation>(fallback.docs[0]);
    } catch (error) {
        if (isUnavailableCollection(error)) return snapshotPresentation;
        throw error;
    }
}

async function getSnapshotSources(movieId: string): Promise<TechnicalSourceRecord[]> {
    const snapshot = await getStaticSnapshot();
    const entityIds = new Set(
        snapshot.presentations
            .filter((presentation) => String(presentation.movieId) === String(movieId))
            .map((presentation) => presentation.id),
    );
    return snapshot.sourceRecords.filter((source) => entityIds.has(source.entityId));
}

async function loadReferencedDocs<T>(collectionName: string, ids: string[]): Promise<Map<string, T>> {
    const uniqueIds = [...new Set(ids.filter(Boolean))];
    if (uniqueIds.length === 0) return new Map();
    const snapshots = await Promise.all(chunks(uniqueIds, 30).map((group) => (
        getDocs(query(collection(db, collectionName), where(documentId(), 'in', group)))
    )));
    const records = snapshots.flatMap((snapshot) => snapshot.docs.map((item) => withId<T>(item)));
    return new Map(records.map((record) => [(record as { id: string }).id, record]));
}

export async function getMovieExperience(movieId: string): Promise<MovieExperienceData | null> {
    const presentation = await getPresentation(movieId);
    if (!presentation) return null;
    const snapshotSources = await getSnapshotSources(movieId);

    try {
        const [screeningSnapshot, sourceSnapshot] = await Promise.all([
            getDocs(query(collection(db, 'screenings'), where('movieId', '==', movieId), limit(100))),
            getDocs(query(
                collection(db, 'source_records'),
                where('entityId', '==', presentation.id),
                limit(30),
            )),
        ]);
        const now = new Date().toISOString();
        const screenings = screeningSnapshot.docs
            .map((item) => withId<CinemaScreening>(item))
            .filter((screening) => !screening.expiresAt || screening.expiresAt > now);
        const [theaters, auditoriums] = await Promise.all([
            loadReferencedDocs<Theater>('theaters', screenings.map((screening) => screening.theaterId)),
            loadReferencedDocs<AuditoriumCapabilities>('auditoriums', screenings.map((screening) => screening.auditoriumId || '')),
        ]);
        const enriched: EnrichedScreening[] = screenings.map((screening) => ({
            ...screening,
            theater: theaters.get(screening.theaterId),
            auditorium: screening.auditoriumId ? auditoriums.get(screening.auditoriumId) : undefined,
            compatibilityReason: getScreeningCompatibilityReason(presentation, screening.format),
        }));

        return {
            presentation,
            recommendations: buildFormatRecommendations(presentation),
            screenings: enriched,
            sources: Array.from(new Map(
                [
                    ...snapshotSources,
                    ...sourceSnapshot.docs.map((item) => withId<TechnicalSourceRecord>(item)),
                ].map((source) => [source.id, source]),
            ).values()),
        };
    } catch (error) {
        if (!isUnavailableCollection(error)) throw error;
        return {
            presentation,
            recommendations: buildFormatRecommendations(presentation),
            screenings: [],
            sources: snapshotSources,
        };
    }
}
