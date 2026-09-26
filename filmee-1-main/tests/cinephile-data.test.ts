import { describe, expect, it } from 'vitest';
import { parseCsv } from '../services/cinephileDataService';

describe('cinephile CSV parsing', () => {
    it('preserves commas and escaped quotes inside quoted technical fields', () => {
        expect(parseCsv('Movie,Ratio,Notes\r\n"Film, Part II",1.43:1,"A ""full-height"" presentation"')).toEqual([
            ['Movie', 'Ratio', 'Notes'],
            ['Film, Part II', '1.43:1', 'A "full-height" presentation'],
        ]);
    });

    it('ignores blank trailing lines', () => {
        expect(parseCsv('Movie,Ratio\nDune,1.90:1\n\n')).toEqual([
            ['Movie', 'Ratio'],
            ['Dune', '1.90:1'],
        ]);
    });
});
