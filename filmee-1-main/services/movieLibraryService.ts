import { collection, doc, getDocs, onSnapshot, query, where, writeBatch } from 'firebase/firestore';
import type { DocumentReference } from 'firebase/firestore';
import { db } from '../src/firebase';
import type { Movie, UserMovie } from '../types';

export type LibraryStatus = 'watched' | 'watchlist' | null;
type Entry = {
    userId: string;
    movieId: string;
    loading: boolean;
    ready?: Promise<void>;
    tail: Promise<void>;
    refs: DocumentReference[];
    confirmed: UserMovie | null;
    optimistic?: UserMovie | null;
    pending: number;
    revision: number;
};

const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
const librarySnapshots = new Map<string, UserMovie[]>();
const keyFor = (userId: string, movieId: string) => `${userId}_${movieId}`;
const isLibraryStatus = (status: unknown): status is Exclude<LibraryStatus, null> => status === 'watched' || status === 'watchlist';
const libraryQuery = (userId: string) => query(collection(db, 'user_movies'), where('userId', '==', userId));

function publish(userId: string) {
    listeners.get(userId)?.forEach(listener => listener());
}

function entryFor(userId: string, movieId: string): Entry {
    const key = keyFor(userId, movieId);
    let entry = entries.get(key);
    if (!entry) {
        entry = { userId, movieId, loading: false, tail: Promise.resolve(), refs: [], confirmed: null, pending: 0, revision: 0 };
        entries.set(key, entry);
    }
    return entry;
}

function loadEntry(userId: string, movieId: string, entry: Entry): Promise<void> {
    if (!entry.ready) {
        entry.loading = true;
        // Older detail modals persisted TMDB IDs as numbers; newer routes use
        // strings. Discover both representations before cleaning up old records.
        const numericId = Number(movieId);
        const movieFilter = /^\d+$/.test(movieId) && Number.isSafeInteger(numericId)
            ? where('movieId', 'in', [movieId, numericId])
            : where('movieId', '==', movieId);
        entry.ready = getDocs(query(libraryQuery(userId), movieFilter))
            .then(snapshot => {
                const documents = snapshot.docs.filter(item => isLibraryStatus(item.data().status));
                entry.refs = documents.map(item => item.ref);
                const saved = documents.find(item => item.id === keyFor(userId, movieId)) ?? documents[0];
                entry.confirmed = saved ? { ...saved.data(), id: saved.id } as UserMovie : null;
            })
            .catch(error => {
                entry.ready = undefined;
                throw error;
            }).finally(() => { entry.loading = false; });
    }
    return entry.ready;
}

export async function getLibraryStatus(userId: string, movieId: string): Promise<LibraryStatus> {
    const entry = entryFor(userId, movieId);
    if (!entry.pending && !entry.loading && entry.optimistic === undefined) entry.ready = undefined;
    await loadEntry(userId, movieId, entry);
    return entry.optimistic !== undefined ? entry.optimistic?.status ?? null : entry.confirmed?.status ?? null;
}

export function setLibraryStatus(userId: string, movie: Movie, status: LibraryStatus): Promise<void> {
    const movieId = String(movie.id);
    const key = keyFor(userId, movieId);
    const entry = entryFor(userId, movieId);
    const revision = ++entry.revision;
    const saved: UserMovie | null = status ? {
        id: key, userId, movieId, status, dateAdded: new Date().toISOString(),
        movie: {
            id: movieId, title: movie.title, year: movie.year || 0, poster: movie.poster || '',
            rating: movie.rating || 0, media_type: movie.media_type || 'movie', release_date: movie.release_date || '',
        },
        tmdbRefreshedAt: new Date().toISOString(),
    } : null;
    entry.optimistic = saved;
    entry.pending++;
    publish(userId);

    // Only the first operation discovers old random IDs. Later requests use the
    // confirmed document set, in click order, so a removed record is never
    // deleted twice and rejected writes cannot leave a partially changed list.
    const operation = entry.tail.then(async () => {
        await loadEntry(userId, movieId, entry);
        const canonical = doc(db, 'user_movies', key);
        const batch = writeBatch(db);
        if (saved) {
            const { id: _id, ...data } = saved;
            batch.set(canonical, data);
        }
        entry.refs.forEach(reference => {
            if (!saved || reference.id !== key) batch.delete(reference);
        });
        await batch.commit();
        entry.refs = saved ? [canonical] : [];
        entry.confirmed = saved;
    });
    // A failed request must not stop a later click or retry from being saved.
    entry.tail = operation.catch(() => undefined);
    return operation.finally(() => {
        entry.pending--;
        if (entry.revision === revision) entry.optimistic = entry.confirmed;
        publish(userId);
    });
}

function selectMovies(userId: string, status: Exclude<LibraryStatus, null>, rows: UserMovie[], observed = true): UserMovie[] {
    const movies = new Map<string, UserMovie>();
    rows.filter(row => isLibraryStatus(row.status)).forEach(row => {
        const movieId = String(row.movieId);
        if (!movies.has(movieId) || row.id === keyFor(userId, movieId)) movies.set(movieId, row);
    });
    entries.forEach(entry => {
        if (entry.userId !== userId || entry.optimistic === undefined) return;
        const movieId = entry.movieId;
        if (observed && !entry.pending && (movies.get(movieId)?.status ?? null) === (entry.optimistic?.status ?? null)) {
            entry.optimistic = undefined;
        } else if (entry.optimistic) {
            movies.set(movieId, entry.optimistic);
        } else {
            movies.delete(movieId);
        }
    });
    return Array.from(movies.values()).filter(movie => movie.status === status);
}

export async function getLibraryMovies(userId: string, status: Exclude<LibraryStatus, null>): Promise<UserMovie[]> {
    const snapshot = await getDocs(libraryQuery(userId));
    return selectMovies(userId, status, snapshot.docs.map(item => ({ ...item.data(), id: item.id } as UserMovie)));
}

export function subscribeToLibraryMovies(
    userId: string, status: Exclude<LibraryStatus, null>, callback: (movies: UserMovie[], loaded: boolean) => void,
    onError?: (error: Error) => void,
): () => void {
    let rows = librarySnapshots.get(userId) ?? [];
    let observed = librarySnapshots.has(userId);
    const emit = () => callback(selectMovies(userId, status, rows, observed), observed);
    const subscribers = listeners.get(userId) ?? new Set<() => void>();
    listeners.set(userId, subscribers);
    subscribers.add(emit);
    emit();
    const unsubscribe = onSnapshot(libraryQuery(userId), snapshot => {
        observed = true;
        rows = snapshot.docs.map(item => ({ ...item.data(), id: item.id } as UserMovie));
        librarySnapshots.set(userId, rows);
        emit();
        entries.forEach((entry, key) => {
            if (entry.userId !== userId || entry.pending || entry.loading || entry.optimistic !== undefined) return;
            const movieId = entry.movieId;
            const documents = snapshot.docs.filter(item => String(item.data().movieId) === movieId && isLibraryStatus(item.data().status));
            entry.refs = documents.map(item => item.ref);
            const canonical = documents.find(item => item.id === key) ?? documents[0];
            entry.confirmed = canonical ? { ...canonical.data(), id: canonical.id } as UserMovie : null;
            entry.ready = Promise.resolve();
        });
    }, onError);
    return () => {
        subscribers.delete(emit);
        if (!subscribers.size) listeners.delete(userId);
        unsubscribe();
    };
}
