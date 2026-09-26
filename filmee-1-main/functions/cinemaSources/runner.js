const { contentHash } = require('./normalization');

const ENTITY_COLLECTIONS = {
    movie_presentation: 'movie_presentations',
    theater: 'theaters',
    auditorium: 'auditoriums',
    screening: 'screenings',
};

/**
 * Run one isolated public-source adapter. Adapters are responsible only for
 * fetching/parsing their own source and returning normalized records. The
 * runner owns hashing, provenance, Firestore writes and failure bookkeeping.
 */
async function runCinemaSourceAdapter(adapter, { db, now = new Date(), logger = console }) {
    const startedAt = now.toISOString();
    const runRef = db.collection('scrape_runs').doc();
    const sourceRef = db.collection('sources').doc(adapter.id);

    try {
        const snapshot = await adapter.fetchSnapshot();
        const hash = contentHash(snapshot.normalizedContent);
        const previous = await sourceRef.get();

        if (previous.exists && previous.data().contentHash === hash) {
            await Promise.all([
                sourceRef.set({ lastCheckedAt: startedAt }, { merge: true }),
                runRef.set({ sourceId: adapter.id, startedAt, completedAt: startedAt, status: 'unchanged', recordCount: 0 }),
            ]);
            return { status: 'unchanged', recordCount: 0 };
        }

        const records = Array.isArray(snapshot.records) ? snapshot.records : [];
        const batch = db.batch();
        batch.set(sourceRef, {
            name: adapter.name,
            type: adapter.type,
            priority: adapter.priority,
            sourceUrl: snapshot.sourceUrl,
            contentHash: hash,
            lastCheckedAt: startedAt,
            lastSuccessfulAt: startedAt,
            active: true,
        }, { merge: true });

        records.forEach((record) => {
            const collectionName = ENTITY_COLLECTIONS[record.entityType];
            if (!collectionName || !record.entityId || !record.data) return;
            batch.set(db.collection(collectionName).doc(record.entityId), {
                ...record.data,
                lastVerifiedAt: startedAt,
            }, { merge: true });

            (record.facts || []).forEach((fact) => {
                const factId = contentHash(`${adapter.id}:${record.entityType}:${record.entityId}:${fact.fieldName}`).slice(0, 32);
                batch.set(db.collection('source_records').doc(factId), {
                    entityType: record.entityType,
                    entityId: record.entityId,
                    fieldName: fact.fieldName,
                    value: fact.value,
                    sourceUrl: fact.sourceUrl || snapshot.sourceUrl,
                    sourceName: adapter.name,
                    sourceType: adapter.type,
                    scrapedAt: startedAt,
                    verifiedAt: startedAt,
                    confidence: fact.confidence || 'official',
                    rawReference: fact.rawReference || null,
                }, { merge: true });
            });
        });

        batch.set(runRef, { sourceId: adapter.id, startedAt, completedAt: startedAt, status: 'succeeded', recordCount: records.length });
        await batch.commit();
        return { status: 'succeeded', recordCount: records.length };
    } catch (error) {
        logger.error?.(`Cinema source ${adapter.id} failed`, error);
        await runRef.set({
            sourceId: adapter.id,
            startedAt,
            completedAt: new Date().toISOString(),
            status: 'failed',
            error: String(error?.message || error).slice(0, 1_000),
        });
        throw error;
    }
}

module.exports = { ENTITY_COLLECTIONS, runCinemaSourceAdapter };
