const crypto = require('node:crypto');

const compact = (value) => String(value || '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ');

function normalizeFormatLabel(rawLabel) {
    const originalLabel = compact(rawLabel);
    const label = originalLabel.toUpperCase().replace(/[®™]/g, '').replace(/\s+/g, ' ');
    const attributes = [];

    if (/\bDOLBY ATMOS\b/.test(label)) attributes.push('DOLBY_ATMOS');
    if (/\bDOLBY VISION\b/.test(label)) attributes.push('DOLBY_VISION');
    if (/\b3D\b/.test(label)) attributes.push('3D');
    if (/\bHFR\b|HIGH FRAME RATE/.test(label)) attributes.push('HFR');

    let format = null;
    if (/IMAX.*(?:15\s*\/\s*70|70\s*MM)|(?:15\s*\/\s*70|70\s*MM).*IMAX/.test(label)) format = 'IMAX_70MM';
    else if (/IMAX.*(?:GT|DUAL).*LASER|(?:GT|DUAL).*LASER.*IMAX/.test(label)) format = 'IMAX_GT_LASER';
    else if (/IMAX.*LASER|LASER.*IMAX/.test(label)) format = 'IMAX_LASER';
    else if (/IMAX.*XENON|XENON.*IMAX/.test(label)) format = 'IMAX_XENON';
    else if (/\bIMAX\b/.test(label)) format = 'IMAX';
    else if (/\bDOLBY CINEMA\b/.test(label)) format = 'DOLBY_CINEMA';
    else if (/\bHDR\s+BY\s+BARCO\b/.test(label)) format = 'HDR_BY_BARCO';
    else if (/\bULTRA\s*AVX\b/.test(label)) format = 'ULTRA_AVX';
    else if (/\bP\s*\[?XL\]?\b/.test(label)) format = 'PXL';
    else if (/\bEPIQ\s+LUXON\b/.test(label)) format = 'EPIQ_LUXON';
    else if (/\bEPIQ\b/.test(label)) format = 'EPIQ';
    else if (/\bONYX\b|CINEMA LED/.test(label)) format = 'ONYX';
    else if (/\bSCREEN\s*X\b/.test(label)) format = 'SCREENX';
    else if (/\b4DX\b/.test(label)) format = '4DX';
    else if (/\bD[ -]?BOX\b/.test(label)) format = 'D_BOX';
    else if (/\bRPX\b/.test(label)) format = 'RPX';
    else if (/\b(?:CINEMARK\s+)?XD\b/.test(label)) format = 'XD';
    else if (/\b70\s*MM\b|\b5\s*\/\s*70\b/.test(label)) format = '70MM';
    else if (/\b35\s*MM\b/.test(label)) format = '35MM';
    else if (/\bLASER\b/.test(label)) format = 'STANDARD_LASER';
    else if (/\bSTANDARD\b/.test(label)) format = 'STANDARD';

    // Seating/service brands and isolated technical adjectives are preserved
    // as attributes, never promoted into a picture/sound recommendation.
    if (/\bVIP\b|\bINSIGNIA\b/.test(label)) attributes.push('PREMIUM_SERVICE');
    if (/\b4K\b/.test(label)) attributes.push('ADVERTISED_4K');
    if (/\bRGB LASER\b/.test(label)) attributes.push('RGB_LASER');

    return { format, attributes: [...new Set(attributes)], originalLabel };
}

function canonicalize(value) {
    if (Array.isArray(value)) return value.map(canonicalize);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]));
}

function contentHash(value) {
    return crypto.createHash('sha256').update(JSON.stringify(canonicalize(value))).digest('hex');
}

module.exports = { canonicalize, compact, contentHash, normalizeFormatLabel };
