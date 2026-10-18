import { afterEach, expect, it, vi } from 'vitest';
import { createPredictionShareImage, predictionShareFileName, predictionShareText, predictionShareUrl, predictionShareUsername } from '../utils/predictionShareCard';
import type { SavedPrediction } from '../types/predict';
const prediction: SavedPrediction = {
    movieId: '101', movie: { movieId: '101', title: 'A film & its sequel', posterPath: null, releaseDate: null, eventId: '', totalInterested: null },
    openingLakh: 6450, verdict: 'SUPER HIT', version: 2, editCount: 1, submittedAt: '2026-10-01', updatedAt: '2026-10-02',
};
afterEach(() => vi.restoreAllMocks());
it('shares a stable public film URL without credentials, a preview origin or account identifiers', () => {
    expect(predictionShareUrl('101')).toBe('https://www.filmeeweb.com/box-office/predict/101');
    expect(predictionShareFileName(prediction, 'story')).toBe('filmee-prediction-101-v2-story.png');
});
it('credits the public username once and clearly separates opening day from lifetime verdict', () => {
    expect(predictionShareUsername(' @@cinefan ')).toBe('@cinefan');
    const text = predictionShareText({ prediction, username: '@cinefan' });
    expect(text).toContain('@cinefan’s opening-day prediction');
    expect(text).toContain('₹64.5 Cr India net · SUPER HIT after its theatrical run');
    expect(text).not.toMatch(/Community|average|email|member/);
});
it.each([
    { openingLakh: 0 }, { openingLakh: 30001 }, { openingLakh: 6401 }, { openingLakh: NaN },
    { verdict: 'FAKE' }, { movieId: 'arbitrary-record' },
])('rejects invalid personal prediction export data %j before loading artwork', async patch => {
    await expect(createPredictionShareImage({ prediction: { ...prediction, ...patch } as SavedPrediction, username: 'cinefan' }, 'portrait')).rejects.toThrow('saved prediction');
});
it('does not fabricate a username when the public profile is unavailable', async () => {
    await expect(createPredictionShareImage({ prediction, username: '' }, 'portrait')).rejects.toThrow('public username');
});
