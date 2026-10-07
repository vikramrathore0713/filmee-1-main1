const functions = require("firebase-functions");
const admin = require("firebase-admin");
const fetch = require("node-fetch");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { refreshPersistedTmdbMetadata } = require("./tmdbMetadataRefresh");
const { aggregateNews } = require("./newsAggregation");
const { updateBadgeStatsForReviewWrite } = require("./badgeStats");
const { deleteOwnAccount, cleanupDeletedAuthAccount } = require("./accountDeletion");
const fs = require("node:fs/promises");
const path = require("node:path");

// Load environment variables from .env file
require("dotenv").config();

// Access the API key from environment variables
const TMDB_KEY = process.env.TMDB_KEY;
const TMDB_API = "https://api.themoviedb.org/3";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (admin.apps.length === 0) {
    admin.initializeApp();
}

exports.deleteOwnAccount = functions.runWith({ timeoutSeconds: 540, memory: "256MB" })
    .https.onCall((data, context) => deleteOwnAccount({
        data, context, db: admin.firestore(), auth: admin.auth(),
        bucket: admin.storage().bucket(), HttpsError: functions.https.HttpsError,
    }));

// Console/API Auth deletions do not otherwise remove the separate Firestore
// profile. Retry transient failures and derive identity only from the event.
exports.cleanupDeletedAuthAccount = functions
    .runWith({ timeoutSeconds: 540, memory: "256MB", failurePolicy: true })
    .auth.user().onDelete(user => cleanupDeletedAuthAccount({
        uid: user.uid, db: admin.firestore(), auth: admin.auth(),
        bucket: admin.storage().bucket(),
    }));

// Initialize Gemini
const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);

exports.tmdbProxy = functions.https.onRequest(async (req, res) => {
    // Enable CORS
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    // Cache for 1 hour in browser, 2 hours in CDN
    res.set("Cache-Control", "public, max-age=3600, s-maxage=7200");

    if (req.method === "OPTIONS") {
        res.status(204).send("");
        return;
    }

    try {
        const endpoint = req.query.endpoint;
        if (!endpoint) {
            res.status(400).send("Missing endpoint parameter");
            return;
        }

        // Construct the full URL
        const url = new URL(`${TMDB_API}${endpoint}`);

        // Add API Key
        url.searchParams.append("api_key", TMDB_KEY);

        // Forward all other query parameters
        Object.keys(req.query).forEach((key) => {
            if (key !== "endpoint") {
                url.searchParams.append(key, req.query[key]);
            }
        });

        const response = await fetch(url.toString());

        if (!response.ok) {
            const errorText = await response.text();
            console.error(`TMDB API Error: ${response.status} ${errorText}`);
            res.status(response.status).send(errorText);
            return;
        }

        const data = await response.json();
        res.status(200).json(data);

    } catch (error) {
        console.error("Proxy Error:", error);
        res.status(500).send("Internal Server Error");
    }
});

// Refresh durable TMDB-derived snapshots with a one-month safety margin. The
// worker preserves user content and removes only stale provider metadata when
// a refresh remains impossible at the hard retention boundary.
exports.refreshTmdbMetadata = functions
    .runWith({ timeoutSeconds: 540, memory: "512MB" })
    .pubsub.schedule("every monday 03:00")
    .timeZone("Etc/UTC")
    .onRun(async () => refreshPersistedTmdbMetadata({
        db: admin.firestore(),
        FieldValue: admin.firestore.FieldValue,
        fetchImpl: fetch,
        apiKey: TMDB_KEY,
        logger: functions.logger,
    }));

const NEWS_SNAPSHOT_FILES = {
    hollywood: "news_snapshot.json",
    bollywood: "news_snapshot_bollywood.json",
};

async function loadNewsSnapshot(region) {
    const fileName = NEWS_SNAPSHOT_FILES[region];
    if (!fileName) return null;
    try {
        return JSON.parse(await fs.readFile(path.join(__dirname, "..", "public", fileName), "utf8"));
    } catch {
        // In deployed Functions, Hosting assets are outside the function bundle.
        // Read the same versioned static snapshot from the project's HTTPS host.
        const projectId = process.env.GCLOUD_PROJECT || admin.app().options.projectId;
        if (!projectId) return null;
        try {
            const response = await fetch(`https://${projectId}.web.app/${fileName}`, { timeout: 4_000 });
            return response.ok ? response.json() : null;
        } catch {
            return null;
        }
    }
}

exports.newsProxy = functions.runWith({ timeoutSeconds: 30, memory: "256MB" }).https.onRequest(async (req, res) => {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
        res.status(204).send("");
        return;
    }
    if (req.method !== "GET") {
        res.set("Allow", "GET, OPTIONS");
        res.status(405).json({ error: "Method not allowed" });
        return;
    }

    const region = String(Array.isArray(req.query.region) ? req.query.region[0] : req.query.region || "").toLowerCase();
    if (region !== "hollywood" && region !== "bollywood") {
        res.set("Cache-Control", "no-store");
        res.status(400).json({ error: "region must be hollywood or bollywood" });
        return;
    }

    try {
        const payload = await aggregateNews(region, { fetchImpl: fetch, loadSnapshot: loadNewsSnapshot });
        if (!payload) {
            res.set("Cache-Control", "no-store");
            res.status(503).json({ error: "Cinema news is temporarily unavailable" });
            return;
        }
        res.set("Cache-Control", "public, max-age=300, s-maxage=600, stale-while-revalidate=86400");
        res.status(200).json(payload);
    } catch (error) {
        console.error("News aggregation failed", error);
        res.set("Cache-Control", "no-store");
        res.status(503).json({ error: "Cinema news is temporarily unavailable" });
    }
});

exports.syncBadgeReviewStats = functions.firestore
    .document("reviews/{reviewId}")
    .onWrite(async (change) => updateBadgeStatsForReviewWrite({
        db: admin.firestore(),
        before: change.before.exists
            ? { ...change.before.data(), __badgeCreatedAt: change.before.createTime }
            : null,
        after: change.after.exists
            ? { ...change.after.data(), __badgeCreatedAt: change.after.createTime }
            : null,
        FieldValue: admin.firestore.FieldValue,
        logger: functions.logger,
    }));

exports.generateAntigravityContent = functions.https.onRequest(async (req, res) => {
    // Enable CORS
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
        res.status(204).send("");
        return;
    }

    if (req.method !== "POST") {
        res.status(405).send("Method Not Allowed");
        return;
    }

    try {
        const { prompt, model = "gemini-pro" } = req.body;

        if (!prompt) {
            res.status(400).send("Missing prompt");
            return;
        }

        // Use the Google Generative AI SDK
        const genModel = genAI.getGenerativeModel({ model: model });
        const result = await genModel.generateContent(prompt);
        const response = await result.response;
        const text = response.text();

        res.status(200).json({ text });

    } catch (error) {
        console.error("Gemini API Error:", error);
        res.status(500).send("Internal Server Error");
    }
});
