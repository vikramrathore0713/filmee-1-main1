/** Rules can reject a stale reaction before Firestore reports its version conflict.
 * Retry only when a fresh server read proves the reaction changed concurrently.
 * Unchanged permission failures remain failures; the same rules apply on retry.
 */
export async function commitActivity<T>(commit: () => Promise<T>, hasConcurrentChange: () => Promise<boolean>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
        try { return await commit(); } catch (error) {
            const code = (error as { code?: string }).code?.replace(/^firestore\//, '');
            if (code !== 'permission-denied' || attempt >= 2 || !await hasConcurrentChange()) throw error;
        }
    }
}
