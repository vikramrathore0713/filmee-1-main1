import type { Context } from "@netlify/edge-functions";
import { profileShareUrl } from '../../utils/profileNavigation.ts';

// Social media bot user agent patterns
const SOCIAL_BOT_PATTERNS = [
    'twitterbot',
    'facebookexternalhit',
    'linkedinbot',
    'slackbot',
    'telegrambot',
    'whatsapp',
    'discordbot',
    'pinterest',
    'googlebot',
    'bingbot',
];

function isSocialBot(userAgent: string): boolean {
    const ua = userAgent.toLowerCase();
    return SOCIAL_BOT_PATTERNS.some(pattern => ua.includes(pattern));
}

function extractUsername(url: string): string | null {
    const match = url.match(/\/profile\/([^/?#]+)/);
    return match ? match[1] : null;
}

interface UserData {
    displayName: string;
    username: string;
    bio: string;
    profileImageUrl: string;
    stats: {
        dialogs: number;
        reviews: number;
        watched: number;
        watchlist: number;
        followers: number;
    };
}

async function fetchUserFromFirebase(username: string): Promise<UserData | null> {
    const projectId = Deno.env.get('FIREBASE_PROJECT_ID');
    const clientEmail = Deno.env.get('FIREBASE_CLIENT_EMAIL');
    const privateKey = Deno.env.get('FIREBASE_PRIVATE_KEY')?.replace(/\\n/g, '\n');

    if (!projectId || !clientEmail || !privateKey) {
        console.error('Missing Firebase credentials');
        return null;
    }

    try {
        // Create a JWT for Firebase REST API
        const now = Math.floor(Date.now() / 1000);
        const header = { alg: 'RS256', typ: 'JWT' };
        const payload = {
            iss: clientEmail,
            sub: clientEmail,
            aud: `https://firestore.googleapis.com/`,
            iat: now,
            exp: now + 3600,
        };

        // Base64 encode
        const encode = (obj: object) => btoa(JSON.stringify(obj)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

        // Import the private key
        const keyData = privateKey
            .replace('-----BEGIN PRIVATE KEY-----', '')
            .replace('-----END PRIVATE KEY-----', '')
            .replace(/\s/g, '');

        const binaryKey = Uint8Array.from(atob(keyData), c => c.charCodeAt(0));

        const cryptoKey = await crypto.subtle.importKey(
            'pkcs8',
            binaryKey,
            { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
            false,
            ['sign']
        );

        const signatureInput = `${encode(header)}.${encode(payload)}`;
        const signature = await crypto.subtle.sign(
            'RSASSA-PKCS1-v1_5',
            cryptoKey,
            new TextEncoder().encode(signatureInput)
        );

        const jwt = `${signatureInput}.${btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')}`;

        // Query Firestore for user by username
        const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`;

        const queryResponse = await fetch(firestoreUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${jwt}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                structuredQuery: {
                    from: [{ collectionId: 'users' }],
                    where: {
                        fieldFilter: {
                            field: { fieldPath: 'username' },
                            op: 'EQUAL',
                            value: { stringValue: username }
                        }
                    },
                    limit: 1
                }
            })
        });

        if (!queryResponse.ok) {
            console.error('Firestore query failed:', await queryResponse.text());
            return null;
        }

        const results = await queryResponse.json();

        if (!results || !results[0] || !results[0].document) {
            return null;
        }

        const doc = results[0].document;
        const fields = doc.fields;

        // Extract user data from Firestore document
        const userData: UserData = {
            displayName: fields.displayName?.stringValue || username,
            username: fields.username?.stringValue || username,
            bio: fields.bio?.stringValue || 'Movie enthusiast on Filmee',
            profileImageUrl: fields.profileImageUrl?.stringValue || `https://api.dicebear.com/7.x/thumbs/svg?seed=${username}`,
            stats: {
                dialogs: 0,
                reviews: 0,
                watched: 0,
                watchlist: 0,
                followers: 0
            }
        };

        return userData;

    } catch (error) {
        console.error('Error fetching from Firebase:', error);
        return null;
    }
}

function generateOGHtml(userData: UserData): string {
    const { displayName, username, bio, profileImageUrl } = userData;
    const profileUrl = profileShareUrl(undefined, username);

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${displayName} (@${username}) on Filmee</title>
  
  <!-- Open Graph / Facebook -->
  <meta property="og:type" content="profile">
  <meta property="og:url" content="${profileUrl}">
  <meta property="og:title" content="${displayName} (@${username}) on Filmee">
  <meta property="og:description" content="${bio || 'Movie enthusiast on Filmee'}">
  <meta property="og:image" content="${profileImageUrl}">
  <meta property="og:site_name" content="Filmee">
  
  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary">
  <meta name="twitter:url" content="${profileUrl}">
  <meta name="twitter:title" content="${displayName} (@${username}) on Filmee">
  <meta name="twitter:description" content="${bio || 'Movie enthusiast on Filmee'}">
  <meta name="twitter:image" content="${profileImageUrl}">
  
  <!-- Redirect non-bots to the actual page -->
  <meta http-equiv="refresh" content="0;url=${profileUrl}">
</head>
<body>
  <p>Redirecting to <a href="${profileUrl}">${displayName}'s profile on Filmee</a>...</p>
</body>
</html>`;
}

function generateFallbackHtml(username: string): string {
    const profileUrl = profileShareUrl(undefined, username);

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>@${username} on Filmee</title>
  
  <!-- Open Graph / Facebook -->
  <meta property="og:type" content="profile">
  <meta property="og:url" content="${profileUrl}">
  <meta property="og:title" content="@${username} on Filmee">
  <meta property="og:description" content="Check out this movie enthusiast's profile on Filmee! 🎬🍿">
  <meta property="og:image" content="https://api.dicebear.com/7.x/thumbs/svg?seed=${username}">
  <meta property="og:site_name" content="Filmee">
  
  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary">
  <meta name="twitter:url" content="${profileUrl}">
  <meta name="twitter:title" content="@${username} on Filmee">
  <meta name="twitter:description" content="Check out this movie enthusiast's profile on Filmee! 🎬🍿">
  <meta name="twitter:image" content="https://api.dicebear.com/7.x/thumbs/svg?seed=${username}">
  
  <!-- Redirect non-bots to the actual page -->
  <meta http-equiv="refresh" content="0;url=${profileUrl}">
</head>
<body>
  <p>Redirecting to <a href="${profileUrl}">@${username}'s profile on Filmee</a>...</p>
</body>
</html>`;
}

export default async function handler(request: Request, context: Context) {
    const userAgent = request.headers.get('user-agent') || '';

    // Only intercept for social media bots
    if (!isSocialBot(userAgent)) {
        return context.next();
    }

    const username = extractUsername(request.url);

    if (!username) {
        return context.next();
    }

    console.log(`Social bot detected for profile: ${username}, UA: ${userAgent}`);

    // Try to fetch user data from Firebase
    const userData = await fetchUserFromFirebase(username);

    if (userData) {
        return new Response(generateOGHtml(userData), {
            headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'public, max-age=3600' // Cache for 1 hour
            }
        });
    }

    // Fallback to basic OG tags if user not found or Firebase fails
    return new Response(generateFallbackHtml(username), {
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=300' // Cache fallback for 5 minutes
        }
    });
}
