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
