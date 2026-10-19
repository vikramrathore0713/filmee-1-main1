import { fetchPredictionAverages } from './predictService';
import { validPredictMovieId } from '../utils/predict.js';

/** Existing public aggregates contain counts only, never participant records.
 * One current saved prediction per account/film; edits do not add another. */
export async function predictionInterestCounts(ids: string[], signal?: AbortSignal): Promise<Record<string, number>> {
    const unique = [...new Set(ids.map(String))].filter(validPredictMovieId);
    const chunks = Array.from({ length: Math.ceil(unique.length / 5) }, (_, i) => unique.slice(i * 5, i * 5 + 5));
    const groups = await Promise.all(chunks.map(chunk => fetchPredictionAverages(chunk, signal)));
    const counts = Object.fromEntries(unique.map(id => [id, 0]));
    groups.forEach((group, index) => {
        if (!Array.isArray(group.averages)) throw new Error('Prediction counts are unavailable.');
        const seen = new Set<string>();
        for (const row of group.averages) {
            if (!chunks[index].includes(row.movieId) || seen.has(row.movieId)
                || !Number.isSafeInteger(row.predictionCount) || row.predictionCount < 1) throw new Error('Invalid prediction count.');
            seen.add(row.movieId); counts[row.movieId] = row.predictionCount;
        }
    });
    return counts;
}
