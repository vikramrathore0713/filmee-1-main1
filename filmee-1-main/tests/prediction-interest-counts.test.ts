import { afterEach, expect, it, vi } from 'vitest';
import { predictionInterestCounts } from '../services/predictionInterestCounts';
import { fetchPredictionAverages } from '../services/predictService';
vi.mock('../services/predictService', () => ({ fetchPredictionAverages: vi.fn() }));
const fetchCounts = vi.mocked(fetchPredictionAverages);
afterEach(() => vi.resetAllMocks());

it('uses only the existing public prediction aggregate, batched at five canonical IDs', async () => {
    fetchCounts.mockImplementation(async ids => ({ averages: ids.map(movieId => ({ movieId, predictionCount: 4, averageOpeningLakh: 6500 })) }));
    expect(await predictionInterestCounts(['101','102','103','104','105','106','101']))
        .toEqual({ '101':4,'102':4,'103':4,'104':4,'105':4,'106':4 });
    expect(fetchCounts.mock.calls.map(call => call[0])).toEqual([['101','102','103','104','105'],['106']]);
});

it('uses zero only for a successful empty aggregate and rejects failures or invalid counts', async () => {
    fetchCounts.mockResolvedValueOnce({ averages: [] });
    expect(await predictionInterestCounts(['101'])).toEqual({ '101': 0 });
    fetchCounts.mockRejectedValueOnce(new Error('offline'));
    await expect(predictionInterestCounts(['101'])).rejects.toThrow('offline');
    fetchCounts.mockResolvedValueOnce({ averages: [{ movieId: '101', predictionCount: -1, averageOpeningLakh: 6500 }] });
    await expect(predictionInterestCounts(['101'])).rejects.toThrow('Invalid prediction count');
});
