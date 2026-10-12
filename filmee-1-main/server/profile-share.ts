import { Resvg } from '@resvg/resvg-js';
import { fileURLToPath, URL as NodeURL } from 'node:url';
import { escapeXml, profileCardSvg, type ProfileCardData } from '../shared/profileShareCard.js';
import { limitedImageBytes } from '../shared/limitedImage.js';

const PUBLIC_USER_FIELDS = ['username', 'displayName', 'bio', 'profileImageUrl', 'verificationBadge', 'isProfileSetup', 'isSuspended', 'isShadowBanned', 'accountDeletionPending'];
type Document = { id: string; data: Record<string, any> };
type Config = { projectId: string; apiKey: string; signal: AbortSignal; fetchImpl: typeof fetch };

function decode(value: any): any {
    if ('stringValue' in value) return value.stringValue;
    if ('booleanValue' in value) return value.booleanValue;
    if ('integerValue' in value) return Number(value.integerValue);
    if ('doubleValue' in value) return value.doubleValue;
    if ('mapValue' in value) return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([key, item]) => [key, decode(item)]));
    if ('arrayValue' in value) return (value.arrayValue.values || []).map(decode);
    return null;
}
function document(value: any): Document {
    return { id: String(value.name || '').split('/').pop() || '', data: Object.fromEntries(Object.entries(value.fields || {}).map(([key, item]) => [key, decode(item)])) };
}
async function query(collection: string, field: string, value: string, fields: string[], config: Config, limit = 1001) {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/(default)/documents:runQuery?key=${encodeURIComponent(config.apiKey)}`;
    const response = await config.fetchImpl(url, { method: 'POST', signal: config.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: {
        from: [{ collectionId: collection }], select: { fields: fields.map(fieldPath => ({ fieldPath })) },
        where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } } }, limit,
    } }) });
    if (!response.ok) throw new Error('Public profile read unavailable');
    const payload = await response.json();
    if (!Array.isArray(payload)) throw new Error('Invalid public profile response');
    return payload.filter(item => item.document).map(item => document(item.document));
}

async function publicAvatar(source: unknown, config: Config): Promise<string | undefined> {
    if (typeof source !== 'string') return undefined;
    if (!source.startsWith('/api/media?')) return source;
    const id = new URL(source, 'https://filmeeweb.com').searchParams.get('id');
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return undefined;
    // Spark uploads are public media documents. Read the same bytes as /api/media
    // without a loopback HTTP request or an arbitrary image proxy.
    try {
        const url = new URL(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/(default)/documents/media/${id}`);
        url.searchParams.set('key', config.apiKey);
        ['data', 'contentType'].forEach(field => url.searchParams.append('mask.fieldPaths', field));
        const response = await config.fetchImpl(url, { signal: config.signal });
        if (!response.ok) return undefined;
        const fields = (await response.json()).fields;
        const type = fields?.contentType?.stringValue, bytes = fields?.data?.stringValue;
        if (!['image/webp', 'image/png', 'image/jpeg'].includes(type) || typeof bytes !== 'string' || bytes.length > 220_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(bytes)) return undefined;
        return `data:${type};base64,${bytes}`;
    } catch { return undefined; }
}

/** Uses the existing public Firestore access; no Admin SDK, rules changes or writes. */
export async function readPublicProfile(username: string, config: Config, userId = ''): Promise<ProfileCardData | null> {
    let user: Document | undefined;
    if (userId) {
        const url = new URL(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/(default)/documents/users/${encodeURIComponent(userId)}`);
        url.searchParams.set('key', config.apiKey);
        PUBLIC_USER_FIELDS.forEach(field => url.searchParams.append('mask.fieldPaths', field));
        const response = await config.fetchImpl(url, { signal: config.signal });
        if (response.status === 404) return null;
        if (!response.ok) throw new Error('Public profile read unavailable');
        user = document(await response.json());
    } else {
        [user] = await query('users', 'username', username, PUBLIC_USER_FIELDS, config, 1);
    }
    if (!user || typeof user.data.username !== 'string' || !/^[a-zA-Z0-9_]{1,64}$/.test(user.data.username)
        || user.data.isProfileSetup === false || user.data.isSuspended || user.data.isShadowBanned || user.data.accountDeletionPending) return null;
    const handle = user.data.username;
    const [byId, byHandle, reviews, movies, avatar] = await Promise.allSettled([
        query('dialogs', 'userId', user.id, ['userId', 'username', 'isRetweet'], config),
        query('dialogs', 'username', handle, ['userId', 'username', 'isRetweet'], config),
        query('reviews', 'userId', user.id, ['movieId', 'isRetweet'], config),
        query('user_movies', 'userId', user.id, ['status', 'movieId', 'movie', 'dateAdded'], config),
        publicAvatar(user.data.profileImageUrl, config),
    ]);
    const complete = (result: PromiseSettledResult<Document[]>) => result.status === 'fulfilled' && result.value.length <= 1000 ? result.value : null;
    const originalDialogs = complete(byId), legacyDialogs = complete(byHandle), originalReviews = complete(reviews), library = complete(movies);
    const dialogs = originalDialogs && legacyDialogs ? [...new Map([...originalDialogs, ...legacyDialogs]
        .filter(item => !item.data.isRetweet && (item.data.userId === user!.id || !item.data.userId && item.data.username === handle))
        .map(item => [item.id, item])).values()] : null;
    const originals = originalReviews?.filter(item => !item.data.isRetweet) ?? null;
    const today = new Date().toISOString().slice(0, 10);
    return {
        username: handle, displayName: typeof user.data.displayName === 'string' ? user.data.displayName.slice(0, 160) : handle,
        bio: typeof user.data.bio === 'string' ? user.data.bio.slice(0, 1000) : '',
        avatar: avatar.status === 'fulfilled' ? avatar.value : undefined,
        badge: user.data.verificationBadge,
        posts: dialogs && originals ? dialogs.length + originals.length : null,
        watched: library && originals ? new Set([...library.filter(item => item.data.status === 'watched'), ...originals].map(item => item.data.movieId)
            .filter(id => typeof id === 'string' && id || typeof id === 'number' && Number.isFinite(id) && id !== 0)).size : null,
        // Follow identities require sign-in. Crawler reads must preserve that boundary.
        followers: null,
        interests: (library || []).filter(item => item.data.status === 'interested' && /^\d{4}-\d{2}-\d{2}$/.test(item.data.movie?.release_date || '') && item.data.movie.release_date > today)
            .sort((a, b) => String(b.data.dateAdded || '').localeCompare(String(a.data.dateAdded || ''))).slice(0, 2)
            .map(item => ({ title: String(item.data.movie.title || '').slice(0, 160), date: item.data.movie.release_date, poster: item.data.movie.poster })),
    };
}

const cache = new Map<string, { at: number; work: Promise<ProfileCardData | null> }>();
export function loadPublicProfile(username: string, userId = '') {
    const configuredProject = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '';
    const projectId = configuredProject.replace(/\.(firebasestorage\.app|appspot\.com)$/, '');
    const apiKey = process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '';
    if (!/^[a-z][a-z0-9-]{4,62}$/.test(projectId) || !apiKey) throw new Error('Public profile configuration unavailable');
    const key = `${projectId}:${userId ? 'id:' + userId : 'handle:' + username}`;
    const previous = cache.get(key);
    if (previous && Date.now() - previous.at < 300_000) return previous.work;
    const work = readPublicProfile(username, { projectId, apiKey, signal: AbortSignal.timeout(8000), fetchImpl: fetch }, userId);
    const entry = { at: Date.now(), work };
    cache.set(key, entry);
    while (cache.size > 40) cache.delete(cache.keys().next().value!);
    void work.then(result => { if (!result && cache.get(key) === entry) cache.delete(key); }, () => { if (cache.get(key) === entry) cache.delete(key); });
    return work;
}

export function profileMetadata(data: ProfileCardData) {
    const url = `https://filmeeweb.com/profile/${encodeURIComponent(data.username)}`;
    const image = `https://filmeeweb.com/api/profile-card?username=${encodeURIComponent(data.username)}`;
    const title = `${data.displayName} (@${data.username}) on FILMEE`;
    const stats = [data.posts !== null ? `${data.posts} posts` : '', data.watched !== null ? `${data.watched} watched` : ''].filter(Boolean).join(' · ');
    const description = [data.bio, stats].filter(Boolean).join(' · ') || 'A movie profile on FILMEE';
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeXml(title)}</title>
    <link rel="canonical" href="${url}"><meta property="og:type" content="profile"><meta property="og:site_name" content="FILMEE">
    <meta property="og:url" content="${url}"><meta property="og:title" content="${escapeXml(title)}"><meta property="og:description" content="${escapeXml(description)}">
    <meta property="og:image" content="${escapeXml(image)}"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${escapeXml(data.displayName)}'s FILMEE profile card">
    <meta name="twitter:card" content="summary_large_image"><meta name="twitter:url" content="${url}"><meta name="twitter:title" content="${escapeXml(title)}"><meta name="twitter:description" content="${escapeXml(description)}"><meta name="twitter:image" content="${escapeXml(image)}"><meta name="twitter:image:alt" content="${escapeXml(data.displayName)}'s FILMEE profile card">
    </head><body><a href="${url}">Open ${escapeXml(data.displayName)}'s profile</a></body></html>`;
}

export async function serverAvatar(source?: string, fetchImpl = fetch): Promise<string | undefined> {
    const maximum = 5 * 1024 * 1024;
    if (!source) return undefined;
    if (/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(source) && source.length < maximum * 1.4) return source;
    try {
        const url = new URL(source);
        if (url.protocol !== 'https:' || url.port || url.username || url.password || !['firebasestorage.googleapis.com', 'api.dicebear.com'].includes(url.hostname)) return undefined;
        const response = await fetchImpl(url, { signal: AbortSignal.timeout(5000), redirect: 'error' });
        if (!response.ok || Number(response.headers.get('content-length')) > maximum) return undefined;
        const type = response.headers.get('content-type')?.split(';')[0];
        const bytes = Buffer.from(await limitedImageBytes(response, maximum));
        if (bytes.length > maximum) return undefined;
        if (type === 'image/svg+xml' && url.hostname === 'api.dicebear.com') return `data:image/png;base64,${new Resvg(bytes, { fitTo: { mode: 'width', value: 300 } }).render().asPng().toString('base64')}`;
        return /^image\/(?:png|jpeg|webp)$/.test(type || '') ? `data:${type};base64,${bytes.toString('base64')}` : undefined;
    } catch { return undefined; }
}

export async function renderProfilePng(data: ProfileCardData) {
    const avatar = await serverAvatar(data.avatar);
    const font = fileURLToPath(new NodeURL('../public/fonts/manrope-share.ttf', import.meta.url));
    const boldFont = fileURLToPath(new NodeURL('../public/fonts/manrope-share-bold.ttf', import.meta.url));
    // No outbound references reach the renderer; the avatar is bounded and embedded.
    return new Resvg(profileCardSvg({ ...data, avatar }, true), { font: { fontFiles: [font, boldFont], loadSystemFonts: false, defaultFontFamily: 'Manrope' } }).render().asPng();
}
