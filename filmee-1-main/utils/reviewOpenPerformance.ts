export type ReviewOpenStage = 'reviewPointerDown' | 'navigationStart' | 'reviewShellPaint' | 'reviewInteractive' | 'reviewDataUpdated';
interface Interaction { id: number; reviewId: string; source: string; stages: Partial<Record<ReviewOpenStage, number>> }
const interactions: Interaction[] = [];
let sequence = 0;

export function beginReviewInteraction(reviewId: string, source = 'pointer'): number {
    const interaction: Interaction = { id: ++sequence, reviewId, source, stages: {} };
    interactions.push(interaction);
    // Keep both the diagnostics and the browser timeline bounded on long sessions.
    if (interactions.length > 24) {
        interactions.shift();
        for (const stage of ['reviewPointerDown', 'navigationStart', 'reviewShellPaint', 'reviewInteractive', 'reviewDataUpdated']) performance.clearMarks(`filmee:${stage}`);
        performance.clearMeasures('filmee:reviewOpenToShell');
    }
    markReviewStage(reviewId, 'reviewPointerDown', interaction.id);
    return interaction.id;
}

export function markReviewStage(reviewId: string, stage: ReviewOpenStage, token?: number): number | undefined {
    let interaction = token === undefined ? [...interactions].reverse().find(item => item.reviewId === reviewId) : interactions.find(item => item.id === token && item.reviewId === reviewId);
    if (stage === 'navigationStart' && (!interaction || interaction.stages.navigationStart !== undefined
        || performance.now() - (interaction.stages.reviewPointerDown ?? 0) > 3000)) {
        interaction = interactions.find(item => item.id === beginReviewInteraction(reviewId, 'activation'));
    }
    if (!interaction || interaction.stages[stage] !== undefined) return interaction?.id;
    const time = performance.now();
    interaction.stages[stage] = time;
    try {
        // navigationStart is a reserved legacy browser timing name. Namespace marks.
        performance.mark(`filmee:${stage}`, { detail: { reviewId, interactionId: interaction.id, source: interaction.source } });
        if (stage === 'reviewShellPaint' && interaction.stages.navigationStart !== undefined) {
            performance.measure('filmee:reviewOpenToShell', { start: interaction.stages.navigationStart, end: time, detail: { reviewId, interactionId: interaction.id } });
        }
    } catch { /* Instrumentation is never part of the critical path. */ }
    return interaction.id;
}

export function getReviewInteractionToken(reviewId: string) {
    return [...interactions].reverse().find(item => item.reviewId === reviewId)?.id;
}
export function getReviewOpenMeasurements() {
    return interactions.map(item => ({ ...item, stages: { ...item.stages } }));
}
