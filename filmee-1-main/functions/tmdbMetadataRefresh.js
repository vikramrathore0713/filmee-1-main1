const TMDB_API = "https://api.themoviedb.org/3";
const POSTER_BASE_URL = "https://image.tmdb.org/t/p/w780";
const TAG_POSTER_BASE_URL = "https://image.tmdb.org/t/p/w92";
const BACKDROP_BASE_URL = "https://image.tmdb.org/t/p/w1280";

// Refresh with a month of headroom, then remove only TMDB-derived fields before
// the six-month limit if TMDB cannot provide a replacement.
const REFRESH_AFTER_MS = 150 * 24 * 60 * 60 * 1000;
// At a weekly cadence, 170 days guarantees the next run still lands before
// even the shortest six-calendar-month window.
const MAX_METADATA_AGE_MS = 170 * 24 * 60 * 60 * 1000;
const NOT_FOUND_PURGE_FAILURES = 2;

class TmdbNotFoundError extends Error {
    constructor(mediaType, id) {
        super(`TMDB ${mediaType} ${id} was not found`);
        this.name = "TmdbNotFoundError";
        this.notFound = true;
    }
}

function timestampToMillis(value) {
    if (!value) return undefined;
    if (typeof value === "string" || typeof value === "number") {
        const parsed = new Date(value).getTime();
        return Number.isFinite(parsed) ? parsed : undefined;
    }
    if (value instanceof Date) return value.getTime();
    if (typeof value.toMillis === "function") return value.toMillis();
    if (typeof value.toDate === "function") return value.toDate().getTime();
    return undefined;
}

function metadataAgeMs(data, nowMs) {
    const sourceTimestamp = data.tmdbRefreshedAt || data.dateAdded || data.createdAt;
    const sourceMillis = timestampToMillis(sourceTimestamp);
    return sourceMillis === undefined ? Number.POSITIVE_INFINITY : Math.max(0, nowMs - sourceMillis);
}

function hasPersistedTmdbMetadata(collectionName, data) {
    if (collectionName === "user_movies") return Boolean(data.movieId || data.movie?.id);
    if (collectionName === "reviews") return Boolean(data.movieId);
    if (collectionName === "predictions") return Boolean(data.movieId);
    if (collectionName === "dialogs") {
        return (Array.isArray(data.movieTags) && data.movieTags.length > 0) || Boolean(data.predictionMovie?.id);
    }
    return false;
}

function titleFor(details, mediaType) {
    return mediaType === "tv" ? details.name : details.title;
}

function releaseDateFor(details, mediaType) {
    return mediaType === "tv" ? details.first_air_date : details.release_date;
}

function releaseYearFor(details, mediaType) {
    const releaseDate = releaseDateFor(details, mediaType);
    if (typeof releaseDate !== "string") return undefined;
    const year = Number.parseInt(releaseDate.slice(0, 4), 10);
    return Number.isFinite(year) ? year : undefined;
}

function normalizedTitle(value) {
    return typeof value === "string" ? value.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
}

async function fetchOneTmdbItem({ fetchImpl, apiKey, mediaType, id }) {
    if (!apiKey) throw new Error("TMDB_KEY is not configured for metadata refresh");

    const url = new URL(`${TMDB_API}/${mediaType}/${encodeURIComponent(String(id))}`);
    url.searchParams.set("api_key", apiKey);
    const response = await fetchImpl(url.toString());

    if (response.status === 404) return undefined;
    if (!response.ok) {
        const error = new Error(`TMDB refresh failed with status ${response.status}`);
        error.status = response.status;
        throw error;
    }

    return response.json();
}

async function resolveTmdbItem({ fetchImpl, apiKey, mediaType, id, titleHint }) {
    const preferredType = mediaType === "tv" || mediaType === "movie" ? mediaType : undefined;
    if (preferredType) {
        const preferred = await fetchOneTmdbItem({ fetchImpl, apiKey, mediaType: preferredType, id });
        if (preferred) return { details: preferred, mediaType: preferredType };

        const fallbackType = preferredType === "movie" ? "tv" : "movie";
        const fallback = await fetchOneTmdbItem({ fetchImpl, apiKey, mediaType: fallbackType, id });
        if (fallback) return { details: fallback, mediaType: fallbackType };
        throw new TmdbNotFoundError(preferredType, id);
    }

    const attempts = await Promise.allSettled([
        fetchOneTmdbItem({ fetchImpl, apiKey, mediaType: "movie", id }),
        fetchOneTmdbItem({ fetchImpl, apiKey, mediaType: "tv", id }),
    ]);
    const candidates = attempts.flatMap((attempt, index) => {
        if (attempt.status !== "fulfilled" || !attempt.value) return [];
        return [{ details: attempt.value, mediaType: index === 0 ? "movie" : "tv" }];
    });

    if (candidates.length === 0) {
        const rejected = attempts.find((attempt) => attempt.status === "rejected");
        if (rejected?.status === "rejected") throw rejected.reason;
        throw new TmdbNotFoundError("movie or tv", id);
    }

    const hint = normalizedTitle(titleHint);
    return candidates.find(({ details, mediaType: candidateType }) => (
        normalizedTitle(titleFor(details, candidateType)) === hint
    )) || candidates[0];
}

function movieFields(details, mediaType) {
    const releaseDate = releaseDateFor(details, mediaType) || "";
    return {
        title: titleFor(details, mediaType) || "",
        year: releaseYearFor(details, mediaType) || "",
        poster: details.poster_path ? `${POSTER_BASE_URL}${details.poster_path}` : "",
        rating: typeof details.vote_average === "number" ? details.vote_average : 0,
        media_type: mediaType,
        release_date: releaseDate,
    };
}

function reviewFields(details, mediaType) {
    return {
        movieTitle: titleFor(details, mediaType) || "",
        moviePoster: details.poster_path ? `${POSTER_BASE_URL}${details.poster_path}` : "",
        movieBackdrop: details.backdrop_path ? `${BACKDROP_BASE_URL}${details.backdrop_path}` : "",
        movieYear: releaseYearFor(details, mediaType) || "",
        mediaType,
    };
}

function predictionFields(details, mediaType) {
    return {
        movieTitle: titleFor(details, mediaType) || "",
        moviePoster: details.poster_path ? `${POSTER_BASE_URL}${details.poster_path}` : null,
        mediaType,
    };
}

function refreshedTag(tag, details, mediaType) {
    return {
        ...tag,
        title: titleFor(details, mediaType) || "",
        media_type: mediaType,
        poster: details.poster_path ? `${TAG_POSTER_BASE_URL}${details.poster_path}` : null,
        year: String(releaseYearFor(details, mediaType) || ""),
    };
}

function deletedFields(FieldValue, fieldNames) {
    return Object.fromEntries(fieldNames.map((fieldName) => [fieldName, FieldValue.delete()]));
}

function purgeUpdates(collectionName, data, FieldValue, nowIso) {
    const common = {
        tmdbRefreshedAt: nowIso,
        tmdbRefreshFailureCount: FieldValue.delete(),
        tmdbRefreshFailedAt: FieldValue.delete(),
        tmdbRefreshNotFound: FieldValue.delete(),
    };

    if (collectionName === "user_movies") {
        return {
            ...common,
            ...deletedFields(FieldValue, [
                "movie.title", "movie.year", "movie.poster", "movie.rating", "movie.release_date",
            ]),
        };
    }
    if (collectionName === "reviews") {
        return {
            ...common,
            ...deletedFields(FieldValue, ["movieTitle", "moviePoster", "movieBackdrop", "movieYear"]),
        };
    }
    if (collectionName === "predictions") {
        return {
            ...common,
            ...deletedFields(FieldValue, ["movieTitle", "moviePoster"]),
        };
    }
    if (collectionName === "dialogs") {
        const movieTags = Array.isArray(data.movieTags)
            ? data.movieTags.map(({ title: _title, poster: _poster, year: _year, ...tag }) => tag)
            : data.movieTags;
        return {
            ...common,
            ...(Array.isArray(movieTags) ? { movieTags } : {}),
            ...deletedFields(FieldValue, ["predictionMovie.title", "predictionMovie.poster"]),
        };
    }
    return common;
}

function createResolver({ fetchImpl, apiKey }) {
    const cache = new Map();
    return (mediaType, id, titleHint) => {
        const typeKey = mediaType === "movie" || mediaType === "tv" ? mediaType : "unknown";
        const key = `${typeKey}:${id}:${typeKey === "unknown" ? normalizedTitle(titleHint) : ""}`;
        if (!cache.has(key)) {
            cache.set(key, resolveTmdbItem({ fetchImpl, apiKey, mediaType, id, titleHint }));
        }
        return cache.get(key);
    };
}

async function refreshedUpdates(collectionName, data, resolve, FieldValue, nowIso) {
    const common = {
        tmdbRefreshedAt: nowIso,
        tmdbRefreshFailureCount: FieldValue.delete(),
        tmdbRefreshFailedAt: FieldValue.delete(),
        tmdbRefreshNotFound: FieldValue.delete(),
    };

    if (collectionName === "user_movies") {
        const movieId = data.movieId || data.movie?.id;
        const result = await resolve(data.movie?.media_type, movieId, data.movie?.title);
        const movie = movieFields(result.details, result.mediaType);
        return {
            ...common,
            "movie.title": movie.title,
            "movie.year": movie.year,
            "movie.poster": movie.poster,
            "movie.rating": movie.rating,
            "movie.media_type": movie.media_type,
            "movie.release_date": movie.release_date,
        };
    }

    if (collectionName === "reviews") {
        const result = await resolve(data.mediaType, data.movieId, data.movieTitle);
        return { ...common, ...reviewFields(result.details, result.mediaType) };
    }

    if (collectionName === "predictions") {
        const result = await resolve(data.mediaType, data.movieId, data.movieTitle);
        return { ...common, ...predictionFields(result.details, result.mediaType) };
    }

    if (collectionName === "dialogs") {
        const failures = [];
        const movieTags = Array.isArray(data.movieTags)
            ? await Promise.all(data.movieTags.map(async (tag) => {
                try {
                    const result = await resolve(tag.media_type, tag.id, tag.title);
                    return refreshedTag(tag, result.details, result.mediaType);
                } catch (error) {
                    failures.push(error);
                    return tag;
                }
            }))
            : undefined;

        let predictionMovie = data.predictionMovie;
        if (predictionMovie?.id) {
            try {
                const result = await resolve(predictionMovie.mediaType, predictionMovie.id, predictionMovie.title);
                predictionMovie = {
                    ...predictionMovie,
                    title: titleFor(result.details, result.mediaType) || "",
                    poster: result.details.poster_path ? `${POSTER_BASE_URL}${result.details.poster_path}` : null,
                    mediaType: result.mediaType,
                };
            } catch (error) {
                failures.push(error);
            }
        }

        if (failures.length > 0) throw failures[0];
        return {
            ...common,
            ...(movieTags ? { movieTags } : {}),
            ...(predictionMovie ? { predictionMovie } : {}),
        };
    }

    return common;
}

async function mapWithConcurrency(items, concurrency, callback) {
    let nextIndex = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (nextIndex < items.length) {
            const index = nextIndex;
            nextIndex += 1;
            await callback(items[index]);
        }
    });
    await Promise.all(workers);
}

async function refreshPersistedTmdbMetadata({
    db,
    FieldValue,
    fetchImpl,
    apiKey,
    now = new Date(),
    logger = console,
}) {
    const collectionNames = ["user_movies", "reviews", "predictions", "dialogs"];
    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    const snapshots = await Promise.all(collectionNames.map(async (collectionName) => ({
        collectionName,
        snapshot: await db.collection(collectionName).get(),
    })));
    const staleDocuments = snapshots.flatMap(({ collectionName, snapshot }) => (
        snapshot.docs
            .map((document) => ({ collectionName, document, data: document.data() }))
            .filter(({ data }) => (
                hasPersistedTmdbMetadata(collectionName, data) &&
                metadataAgeMs(data, nowMs) >= REFRESH_AFTER_MS
            ))
    ));

    const resolve = createResolver({ fetchImpl, apiKey });
    const result = { scanned: snapshots.reduce((sum, item) => sum + item.snapshot.size, 0), stale: staleDocuments.length, refreshed: 0, purged: 0, failed: 0 };

    await mapWithConcurrency(staleDocuments, 8, async ({ collectionName, document, data }) => {
        try {
            const updates = await refreshedUpdates(collectionName, data, resolve, FieldValue, nowIso);
            await document.ref.update(updates);
            result.refreshed += 1;
        } catch (error) {
            const failureCount = (Number(data.tmdbRefreshFailureCount) || 0) + 1;
            const hardExpired = metadataAgeMs(data, nowMs) >= MAX_METADATA_AGE_MS;
            const repeatedNotFound = error?.notFound === true && failureCount >= NOT_FOUND_PURGE_FAILURES;

            if (hardExpired || repeatedNotFound) {
                await document.ref.update(purgeUpdates(collectionName, data, FieldValue, nowIso));
                result.purged += 1;
                logger.warn("Purged expired TMDB metadata", { collectionName, documentId: document.id, reason: error.message });
                return;
            }

            await document.ref.update({
                tmdbRefreshFailureCount: failureCount,
                tmdbRefreshFailedAt: nowIso,
                tmdbRefreshNotFound: error?.notFound === true,
            });
            result.failed += 1;
            logger.warn("TMDB metadata refresh will be retried", { collectionName, documentId: document.id, reason: error.message });
        }
    });

    logger.info("TMDB metadata refresh complete", result);
    return result;
}

module.exports = {
    MAX_METADATA_AGE_MS,
    REFRESH_AFTER_MS,
    hasPersistedTmdbMetadata,
    metadataAgeMs,
    movieFields,
    purgeUpdates,
    refreshPersistedTmdbMetadata,
    reviewFields,
};
