const functions = require("firebase-functions");
const admin = require("firebase-admin");
const fetch = require("node-fetch");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { refreshPersistedTmdbMetadata } = require("./tmdbMetadataRefresh");

// Load environment variables from .env file
require("dotenv").config();

// Access the API key from environment variables
const TMDB_KEY = process.env.TMDB_KEY;
const TMDB_API = "https://api.themoviedb.org/3";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (admin.apps.length === 0) {
    admin.initializeApp();
}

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

exports.newsProxy = functions.https.onRequest(async (req, res) => {
    // Enable CORS
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    // Cache for 10 minutes
    res.set("Cache-Control", "public, max-age=600, s-maxage=1200");

    if (req.method === "OPTIONS") {
        res.status(204).send("");
        return;
    }

    try {
        const targetUrl = req.query.url;
        if (!targetUrl) {
            res.status(400).send("Missing url parameter");
            return;
        }

        // Security: Validate domain
        const allowedDomains = [
            "screenrant.com",
            "collider.com",
            "variety.com",
            "deadline.com",
            "movieweb.com",
            "lrmonline.com",
            "consequence.net",
            "www.eonline.com",
            "www.pinkvilla.com",
            "www.bollywoodhungama.com",
            "www.koimoi.com",
            "www.filmfare.com",
            "hollywoodreporterindia.com"
        ];

        try {
            const parsedUrl = new URL(targetUrl);
            const hostname = parsedUrl.hostname;
            const isAllowed = allowedDomains.some(domain => hostname === domain || hostname.endsWith("." + domain));

            if (!isAllowed) {
                console.warn(`Blocked SSRF attempt to: ${targetUrl}`);
                res.status(403).send("Forbidden: Domain not allowed");
                return;
            }
        } catch (e) {
            res.status(400).send("Invalid URL");
            return;
        }

        const response = await fetch(targetUrl);

        if (!response.ok) {
            const errorText = await response.text();
            console.error(`News Proxy Error: ${response.status} ${errorText}`);
            res.status(response.status).send(errorText);
            return;
        }

        const contentType = response.headers.get("content-type");
        if (contentType) {
            res.set("Content-Type", contentType);
        }

        const data = await response.text();
        res.status(200).send(data);

    } catch (error) {
        console.error("News Proxy Error:", error);
        res.status(500).send("Internal Server Error");
    }
});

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
