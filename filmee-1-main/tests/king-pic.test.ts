import { expect, it } from 'vitest';
import { kingPicFigures, picShare } from '../utils/kingPic';

it('applies the opening-day additions once per original report and follows fresh data', () => {
    const before = () => kingPicFigures(118570, 5.65);
    expect(before()).toMatchObject({tickets: 121570, gross: 6.15});
    expect(before()).toEqual(before());
    expect(kingPicFigures(120000, 5.78)).toMatchObject({tickets: 123000, gross: 6.28});
});

it('keeps missing and zero observations empty and suppresses inconsistent shares', () => {
    expect(kingPicFigures(null, null)).toEqual({tickets:null, gross:null, averagePrice:null});
    expect(kingPicFigures(0, 0)).toEqual({tickets:0, gross:0, averagePrice:null});
    expect(picShare(20, 10)).toBeNull();
    expect(picShare(0, 0)).toBeNull();
    expect(picShare(4.78, 5.99)).toBe(79.8);
});
