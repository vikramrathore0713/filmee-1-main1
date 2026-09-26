const test = require('node:test');
const assert = require('node:assert/strict');
const { contentHash, normalizeFormatLabel } = require('./normalization');

test('normalizes explicit cinema labels without inferring missing capabilities', () => {
    assert.deepEqual(normalizeFormatLabel('IMAX 15/70'), {
        format: 'IMAX_70MM', attributes: [], originalLabel: 'IMAX 15/70',
    });
    assert.deepEqual(normalizeFormatLabel('UltraAVX + Dolby Atmos'), {
        format: 'ULTRA_AVX', attributes: ['DOLBY_ATMOS'], originalLabel: 'UltraAVX + Dolby Atmos',
    });
    assert.deepEqual(normalizeFormatLabel('VIP 4K'), {
        format: null, attributes: ['PREMIUM_SERVICE', 'ADVERTISED_4K'], originalLabel: 'VIP 4K',
    });
});

test('content hashing is stable across object key order', () => {
    assert.equal(contentHash({ b: 2, a: { d: 4, c: 3 } }), contentHash({ a: { c: 3, d: 4 }, b: 2 }));
});
