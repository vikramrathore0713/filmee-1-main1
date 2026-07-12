import { mockDb } from "../mockDb";
import { fetchTMDB } from "../services/tmdbService";
import { UserMovie, Movie } from "../types";

// --- Output Types ---
export interface CineMatchResult {
    cineMatchUnlocked: boolean;
    // Locked Fields
    showLockIcon: boolean;
    userAProgress?: number;
    userBProgress?: number;
    userAProgressBar?: number;
    userBProgressBar?: number;
    message?: string;
    lockedCTA?: string;

    // Unlocked Fields
    showPercentageIcon: boolean;
    score?: number;
    showPercentageIconValue?: number;
    scoreBadge?: 'MOVIE BUFFS' | 'MOVIE BUDDIES' | 'CINE PAIR' | 'PERFECT MATCH';

    // Insights
    commonMovies?: CommonItem<Movie>[];
    commonGenres?: CommonItem<string>[];
    commonActors?: CommonItem<string>[];
    uniqueRecommendationsA?: RecommendationItem[];
    uniqueRecommendationsB?: RecommendationItem[];

    // Hints
    uiLayoutHints?: {
        cineMatchBadgePosition: 'profile_header_right';
        cineMatchTapActionLocked: 'openLockedProgressModal';
        cineMatchTapActionUnlocked: 'openCineMatchInsightScreen';
        insightScreenSections: string[];
    };

    // Debug
    debug?: any;
}

interface CommonItem<T> {
    id: string; // for genre/actor
    item?: T; // Holds the movie object
    name?: string; // for genre/actor
    relevance: number;
    poster_path?: string; // for movies
}

interface RecommendationItem {
    id: string;
    title: string;
    poster: string;
    matchedGenres: string[];
    recommendationScore: number;
    rating?: number;
}

// --- Internal Types ---
interface EnrichedMovie extends Movie {
    vote_count: number;
    genresList: string[]; // names
    castList: string[]; // names
}

// --- Logic ---

export const calculateCineMatch = async (userAId: string, userBId: string, debug: boolean = false): Promise<CineMatchResult> => {
    // 1. Fetch Watched Movies
    const [userAMoviesRaw, userBMoviesRaw] = await Promise.all([
        mockDb.getUserMoviesByUserId(userAId, 'watched'),
        mockDb.getUserMoviesByUserId(userBId, 'watched')
    ]);

    // Deduplicate by MovieID
    const dedup = (list: UserMovie[]) => {
        const unique = new Map<string, UserMovie>();
        list.forEach(m => unique.set(m.movieId, m));
        return Array.from(unique.values());
    };

    const moviesA = dedup(userAMoviesRaw);
    const moviesB = dedup(userBMoviesRaw);

    const countA = moviesA.length;
    const countB = moviesB.length;

    // 2. Check Locked State
    if (countA < 15 || countB < 15) {
        return {
            cineMatchUnlocked: false,
            showLockIcon: true,
            showPercentageIcon: false,
            userAProgress: countA,
            userBProgress: countB,
            userAProgressBar: Math.min((countA / 15) * 100, 100),
            userBProgressBar: Math.min((countB / 15) * 100, 100),
            message: "Cine Match unlocks when both users reach 15 watched movies.",
            lockedCTA: "Keep watching to unlock!"
        };
    }

    // 3. Hydrate Data (Need votes, genres, cast)
    const hydrateMovies = async (userMovies: UserMovie[]): Promise<Map<string, EnrichedMovie>> => {
        const enrichedMap = new Map<string, EnrichedMovie>();
        // Using Promise.all for parallel fetching
        const promises = userMovies.map(async (um) => {
            const movie = um.movie;
            // Fetch fresh details for accurate calculation
            let details: any;
            try {
                const type = movie.media_type === 'tv' ? 'tv' : 'movie';
                details = await fetchTMDB(`/${type}/${movie.id}`, { append_to_response: 'credits' });
            } catch (e) {
                console.error(`TMDB Error for ${movie.id}`, e);
                return null;
            }

            if (!details) return null;

            const enriched: EnrichedMovie = {
                ...movie,
                vote_count: details.vote_count || 0,
                genresList: details.genres?.map((g: any) => g.name) || [],
                castList: details.credits?.cast?.slice(0, 20).map((c: any) => c.name) || [], // top 20 cast
                poster: details.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : movie.poster,
                release_date: details.release_date || details.first_air_date || movie.release_date
            };
            return enriched;
        });

        const results = await Promise.all(promises);
        results.forEach(r => {
            if (r) enrichedMap.set(r.id.toString(), r);
        });
        return enrichedMap;
    };

    const [mapA, mapB] = await Promise.all([
        hydrateMovies(moviesA),
        hydrateMovies(moviesB)
    ]);

    // 4. Compute Counts & Global Frequencies
    // Counts per user
    const countFreqs = (map: Map<string, EnrichedMovie>) => {
        const genreCounts = new Map<string, number>();
        const actorCounts = new Map<string, number>();

        map.forEach(m => {
            m.genresList.forEach(g => genreCounts.set(g, (genreCounts.get(g) || 0) + 1));
            m.castList.forEach(a => actorCounts.set(a, (actorCounts.get(a) || 0) + 1));
        });
        return { genreCounts, actorCounts };
    };

    const freqsA = countFreqs(mapA);
    const freqsB = countFreqs(mapB);

    // Global Frequencies (Combined)
    const allMovieIds = new Set([...mapA.keys(), ...mapB.keys()]);
    const globalMovieFreq = new Map<string, number>();
    allMovieIds.forEach(id => {
        let count = 0;
        if (mapA.has(id)) count++;
        if (mapB.has(id)) count++;
        globalMovieFreq.set(id, count);
    });

    // Genre Global Freq
    const allGenres = new Set([...freqsA.genreCounts.keys(), ...freqsB.genreCounts.keys()]);
    const globalGenreFreq = new Map<string, number>();
    allGenres.forEach(g => {
        const count = (freqsA.genreCounts.get(g) || 0) + (freqsB.genreCounts.get(g) || 0);
        globalGenreFreq.set(g, count);
    });

    // Actor Global Freq
    const allActors = new Set([...freqsA.actorCounts.keys(), ...freqsB.actorCounts.keys()]);
    const globalActorFreq = new Map<string, number>();
    allActors.forEach(a => {
        const count = (freqsA.actorCounts.get(a) || 0) + (freqsB.actorCounts.get(a) || 0);
        globalActorFreq.set(a, count);
    });

    // Popularity Weight Helper
    const getPopWeight = (freq: number) => 1 / (1 + Math.log10(1 + freq));

    // 5. Movie Score
    const nonBB_intersect_movies: string[] = [];
    const nonBB_union_movies: string[] = [];
    const bb_intersect_movies: string[] = [];
    const bb_union_movies: string[] = [];

    let sumWeight_nonBB_intersect = 0;
    let sumWeight_nonBB_union = 0;

    let sumWeight_bb_intersect = 0;
    let sumWeight_bb_union = 0;

    allMovieIds.forEach(id => {
        const m = mapA.get(id) || mapB.get(id);
        if (!m) return;

        const isBlockbuster = m.vote_count > 200000;
        const weight = getPopWeight(globalMovieFreq.get(id) || 1);

        const inA = mapA.has(id);
        const inB = mapB.has(id);

        if (isBlockbuster) {
            bb_union_movies.push(id);
            sumWeight_bb_union += weight;
            if (inA && inB) {
                bb_intersect_movies.push(id);
                sumWeight_bb_intersect += weight;
            }
        } else {
            nonBB_union_movies.push(id);
            sumWeight_nonBB_union += weight;
            if (inA && inB) {
                nonBB_intersect_movies.push(id);
                sumWeight_nonBB_intersect += weight;
            }
        }
    });

    const nonBB_score = sumWeight_nonBB_union > 0 ? (sumWeight_nonBB_intersect / sumWeight_nonBB_union) : 0;
    const bb_score = sumWeight_bb_union > 0 ? (sumWeight_bb_intersect / sumWeight_bb_union) : 0;
    const movieScore = nonBB_score + (bb_score * 0.25);

    // 6. Genre Score
    let sumGenreIntersect = 0;
    let sumGenreUnion = 0;
    const genreMatchWeights = new Map<string, number>();

    allGenres.forEach(g => {
        const freq = globalGenreFreq.get(g) || 0;
        const popWeight = getPopWeight(freq);
        sumGenreUnion += popWeight;

        const cA = freqsA.genreCounts.get(g) || 0;
        const cB = freqsB.genreCounts.get(g) || 0;

        if (cA > 0 && cB > 0) {
            const ratio = Math.min(cA, cB) / Math.max(cA, cB);
            const matchWeight = popWeight * ratio;
            sumGenreIntersect += matchWeight;
            genreMatchWeights.set(g, matchWeight);
        } else {
            genreMatchWeights.set(g, 0);
        }
    });

    const genreScore = sumGenreUnion > 0 ? (sumGenreIntersect / sumGenreUnion) : 0;

    // 7. Actor Score
    let sumActorIntersect = 0;
    let sumActorUnion = 0;
    const actorMatchWeights = new Map<string, number>();

    allActors.forEach(a => {
        const freq = globalActorFreq.get(a) || 0;
        const popWeight = getPopWeight(freq);
        sumActorUnion += popWeight;

        const cA = freqsA.actorCounts.get(a) || 0;
        const cB = freqsB.actorCounts.get(a) || 0;

        if (cA > 0 && cB > 0) {
            const ratio = Math.min(cA, cB) / Math.max(cA, cB);
            const matchWeight = popWeight * ratio;
            sumActorIntersect += matchWeight;
            actorMatchWeights.set(a, matchWeight);
        } else {
            actorMatchWeights.set(a, 0);
        }
    });

    const actorScore = sumActorUnion > 0 ? (sumActorIntersect / sumActorUnion) : 0;

    // 8. Final Score
    const finalRaw = (movieScore * 0.6) + (genreScore * 0.2) + (actorScore * 0.2);
    const finalScore = Math.round(finalRaw * 100);

    // 9. Lists & Sorting
    const currentYear = new Date().getFullYear();
    const getYear = (m: EnrichedMovie) => m.release_date ? parseInt(m.release_date.substring(0, 4)) : 0;

    // Common Movies
    const commonMovieIds = [...nonBB_intersect_movies, ...bb_intersect_movies];
    const commonMoviesList = commonMovieIds.map(id => {
        const m = mapA.get(id)!; // Must exist
        const weight = getPopWeight(globalMovieFreq.get(id) || 2);
        const recentYearFactor = getYear(m) >= (currentYear - 3) ? 1 : 0.5;
        const sharedCount = 2; // By definition common is 2
        const relevance = weight * (1 + recentYearFactor) * sharedCount;
        return {
            id: m.id.toString(),
            item: m,
            relevance,
            poster_path: m.poster
        };
    }).sort((a, b) => b.relevance - a.relevance).slice(0, 10); // Limit 10

    // Common Genres
    const commonGenresList = Array.from(allGenres)
        .filter(g => (freqsA.genreCounts.get(g) || 0) > 0 && (freqsB.genreCounts.get(g) || 0) > 0)
        .map(g => ({
            id: g,
            name: g,
            relevance: genreMatchWeights.get(g) || 0
        }))
        .sort((a, b) => b.relevance - a.relevance)
        .slice(0, 5);

    // Common Actors
    const commonActorsList = Array.from(allActors)
        .filter(a => (freqsA.actorCounts.get(a) || 0) > 0 && (freqsB.actorCounts.get(a) || 0) > 0)
        .map(a => ({
            id: a,
            name: a,
            relevance: actorMatchWeights.get(a) || 0
        }))
        .sort((a, b) => b.relevance - a.relevance)
        .slice(0, 10);

    // 10. Recommendations
    // Candidates A = in B not in A, not blockbuster
    const getRecommendations = (sourceMap: Map<string, EnrichedMovie>, targetMap: Map<string, EnrichedMovie>) => {
        const candidates: RecommendationItem[] = [];
        const top2SharedGenres = commonGenresList.slice(0, 2).map(i => i.name);

        sourceMap.forEach(m => {
            if (targetMap.has(m.id.toString())) return; // Already watched
            if (m.vote_count > 200000) return; // Blockbuster exclusion

            // genreOverlapWithTop2SharedGenres
            const overlapCount = m.genresList.filter(g => top2SharedGenres.includes(g!)).length;

            const weight = getPopWeight(globalMovieFreq.get(m.id.toString()) || 1); // Freq is 1 since only source watched it
            const noveltyScore = 1; // By definition userA hasn't watched

            const recScore = overlapCount * weight * noveltyScore;

            candidates.push({
                id: m.id.toString(),
                title: m.title,
                poster: m.poster || '',
                matchedGenres: m.genresList.filter(g => top2SharedGenres.includes(g!)),
                recommendationScore: recScore,
                rating: m.rating
            });
        });

        return candidates.sort((a, b) => b.recommendationScore - a.recommendationScore).slice(0, 10);
    };

    const uniqueRecommendationsA = getRecommendations(mapB, mapA); // From B for A
    const uniqueRecommendationsB = getRecommendations(mapA, mapB); // From A for B

    // 11. Score Badge
    const getBadge = (s: number): 'MOVIE BUFFS' | 'MOVIE BUDDIES' | 'CINE PAIR' | 'PERFECT MATCH' => {
        if (s <= 25) return 'MOVIE BUFFS';
        if (s <= 50) return 'MOVIE BUDDIES';
        if (s <= 75) return 'CINE PAIR';
        return 'PERFECT MATCH';
    };

    const result: CineMatchResult = {
        cineMatchUnlocked: true,
        showLockIcon: false,
        showPercentageIcon: true,
        score: finalScore,
        showPercentageIconValue: finalScore,
        scoreBadge: getBadge(finalScore),

        commonMovies: commonMoviesList,
        commonGenres: commonGenresList,
        commonActors: commonActorsList,
        uniqueRecommendationsA,
        uniqueRecommendationsB,

        uiLayoutHints: {
            cineMatchBadgePosition: 'profile_header_right',
            cineMatchTapActionLocked: 'openLockedProgressModal',
            cineMatchTapActionUnlocked: 'openCineMatchInsightScreen',
            insightScreenSections: ['scoreHeader', 'commonMoviesGrid', 'commonGenresRow', 'commonActorsRow', 'recommendationsSplit']
        }
    };

    if (debug) {
        result.debug = {
            nonBB_intersection: sumWeight_nonBB_intersect,
            nonBB_union: sumWeight_nonBB_union,
            blockbuster_intersection: sumWeight_bb_intersect,
            blockbuster_union: sumWeight_bb_union,
            genre_intersection: sumGenreIntersect,
            genre_union: sumGenreUnion,
            actor_intersection: sumActorIntersect,
            actor_union: sumActorUnion,
            finalRaw,
            popWeightsSample: Array.from(globalMovieFreq.entries()).slice(0, 5).map(([k, v]) => ({ id: k, freq: v, w: getPopWeight(v) }))
        };
    }

    return result;
};
