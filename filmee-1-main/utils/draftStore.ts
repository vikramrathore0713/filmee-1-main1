const DRAFT_PREFIX = 'filmee:draft:v1';
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

interface DraftEnvelope<T> {
    version: 1;
    userId: string;
    savedAt: number;
    expiresAt: number;
    data: T;
}

const getCachedUserId = (): string | null => {
    try {
        const cachedUser = JSON.parse(localStorage.getItem('cachedUser') || 'null') as { id?: unknown } | null;
        return typeof cachedUser?.id === 'string' && cachedUser.id ? cachedUser.id : null;
    } catch {
        return null;
    }
};

const storageKey = (scope: string, userId: string) => `${DRAFT_PREFIX}:${userId}:${scope}`;

export const draftStore = {
    read<T>(scope: string, ownerId?: string): T | null {
        const userId = ownerId || getCachedUserId();
        if (!userId) return null;

        try {
            const key = storageKey(scope, userId);
            const envelope = JSON.parse(localStorage.getItem(key) || 'null') as DraftEnvelope<T> | null;
            if (!envelope || envelope.version !== 1 || envelope.userId !== userId || envelope.expiresAt <= Date.now()) {
                localStorage.removeItem(key);
                return null;
            }
            return envelope.data;
        } catch {
            return null;
        }
    },

    write<T>(scope: string, data: T, ownerId?: string): void {
        const userId = ownerId || getCachedUserId();
        if (!userId) return;

        try {
            const savedAt = Date.now();
            const envelope: DraftEnvelope<T> = {
                version: 1,
                userId,
                savedAt,
                expiresAt: savedAt + DRAFT_TTL_MS,
                data,
            };
            localStorage.setItem(storageKey(scope, userId), JSON.stringify(envelope));
        } catch {
            // Draft persistence is best-effort and must not block composing.
        }
    },

    remove(scope: string): void {
        const userId = getCachedUserId();
        if (!userId) return;
        try {
            localStorage.removeItem(storageKey(scope, userId));
        } catch {
            // Ignore unavailable storage.
        }
    },

    clearUser(userId: string): void {
        try {
            const prefix = `${DRAFT_PREFIX}:${userId}:`;
            const keys: string[] = [];
            for (let index = 0; index < localStorage.length; index += 1) {
                const key = localStorage.key(index);
                if (key?.startsWith(prefix)) keys.push(key);
            }
            keys.forEach((key) => localStorage.removeItem(key));
        } catch {
            // Ignore unavailable storage.
        }
    },
};

