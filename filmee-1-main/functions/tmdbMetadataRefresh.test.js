const test = require("node:test");
const assert = require("node:assert/strict");
const {
    MAX_METADATA_AGE_MS,
    REFRESH_AFTER_MS,
    metadataAgeMs,
    movieFields,
    purgeUpdates,
    refreshPersistedTmdbMetadata,
} = require("./tmdbMetadataRefresh");

const DELETE = Symbol("delete");
const FieldValue = { delete: () => DELETE };

function fakeDb(documentsByCollection) {
    return {
        collection(name) {
            const documents = (documentsByCollection[name] || []).map((document) => ({
                id: document.id,
                data: () => document.data,
                ref: { update: async (updates) => document.updates.push(updates) },
            }));
            return {
                get: async () => ({ docs: documents, size: documents.length }),
            };
        },
    };
}

test("legacy timestamps are refreshed at five months and hard-expire before six", () => {
    const now = Date.parse("2026-07-01T00:00:00.000Z");
    assert.equal(metadataAgeMs({ createdAt: new Date(now - REFRESH_AFTER_MS).toISOString() }, now), REFRESH_AFTER_MS);
    assert.equal(metadataAgeMs({ createdAt: new Date(now - MAX_METADATA_AGE_MS).toISOString() }, now), MAX_METADATA_AGE_MS);
    assert.equal(metadataAgeMs({}, now), Number.POSITIVE_INFINITY);
});

test("TMDB details map onto the existing user-movie shape", () => {
    assert.deepEqual(movieFields({
        title: "Fresh title",
        release_date: "2026-08-03",
        poster_path: "/poster.jpg",
        vote_average: 8.25,
    }, "movie"), {
        title: "Fresh title",
        year: 2026,
        poster: "https://image.tmdb.org/t/p/w780/poster.jpg",
        rating: 8.25,
        media_type: "movie",
        release_date: "2026-08-03",
    });
});

test("purge updates delete only provider metadata fields", () => {
    const updates = purgeUpdates("reviews", { text: "keep me" }, FieldValue, "2026-07-01T00:00:00.000Z");
    assert.equal(updates.movieTitle, DELETE);
    assert.equal(updates.moviePoster, DELETE);
    assert.equal(updates.movieBackdrop, DELETE);
    assert.equal(updates.movieYear, DELETE);
    assert.equal("text" in updates, false);
});

test("scheduled refresh overwrites stale metadata without touching review content", async () => {
    const review = {
        id: "review-1",
        data: {
            movieId: "42",
            movieTitle: "Old title",
            mediaType: "movie",
            text: "User-authored review",
            createdAt: "2026-01-15T00:00:00.000Z",
        },
        updates: [],
    };
    const result = await refreshPersistedTmdbMetadata({
        db: fakeDb({ reviews: [review] }),
        FieldValue,
        fetchImpl: async () => ({
            ok: true,
            status: 200,
            json: async () => ({
                title: "Current title",
                release_date: "2026-02-01",
                poster_path: "/current.jpg",
                backdrop_path: "/backdrop.jpg",
            }),
        }),
        apiKey: "test-key",
        now: new Date("2026-07-01T00:00:00.000Z"),
        logger: { info() {}, warn() {} },
    });

    assert.equal(result.refreshed, 1);
    assert.equal(review.updates.length, 1);
    assert.equal(review.updates[0].movieTitle, "Current title");
    assert.equal("text" in review.updates[0], false);
});

test("hard-expired metadata is purged when refresh is unavailable", async () => {
    const review = {
        id: "review-2",
        data: {
            movieId: "99",
            movieTitle: "Expired title",
            mediaType: "movie",
            text: "Permanent user content",
            createdAt: "2025-12-01T00:00:00.000Z",
        },
        updates: [],
    };
    const result = await refreshPersistedTmdbMetadata({
        db: fakeDb({ reviews: [review] }),
        FieldValue,
        fetchImpl: async () => ({ ok: false, status: 503 }),
        apiKey: "test-key",
        now: new Date("2026-07-01T00:00:00.000Z"),
        logger: { info() {}, warn() {} },
    });

    assert.equal(result.purged, 1);
    assert.equal(review.updates[0].movieTitle, DELETE);
    assert.equal("text" in review.updates[0], false);
});

test("a repeated TMDB not-found response purges metadata before hard expiry", async () => {
    const prediction = {
        id: "prediction-1",
        data: {
            movieId: "404",
            movieTitle: "Removed title",
            mediaType: "movie",
            predictionText: "Keep this prediction forever",
            createdAt: "2026-01-20T00:00:00.000Z",
            tmdbRefreshFailureCount: 1,
        },
        updates: [],
    };
    const result = await refreshPersistedTmdbMetadata({
        db: fakeDb({ predictions: [prediction] }),
        FieldValue,
        fetchImpl: async () => ({ ok: false, status: 404 }),
        apiKey: "test-key",
        now: new Date("2026-07-01T00:00:00.000Z"),
        logger: { info() {}, warn() {} },
    });

    assert.equal(result.purged, 1);
    assert.equal(prediction.updates[0].movieTitle, DELETE);
    assert.equal("predictionText" in prediction.updates[0], false);
});
