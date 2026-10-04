import { describe, expect, it } from 'vitest';
import { normalizeTitleLanguage, titleLanguageOptions } from '../utils/titleLanguages';

describe('title languages', () => {
    it('uses metadata codes rather than translated title text and returns only distinct loaded languages', () => {
        expect(titleLanguageOptions([
            { originalLanguage: 'hi' }, { originalLanguage: 'EN' }, { originalLanguage: 'hi' },
            { originalLanguage: 'cn' }, { originalLanguage: ' ta ' },
        ])).toEqual([
            { code: 'cn', label: 'Cantonese' }, { code: 'en', label: 'English' },
            { code: 'hi', label: 'Hindi' }, { code: 'ta', label: 'Tamil' },
        ]);
    });

    it('keeps missing, malformed, unknown, and no-language metadata out of the options', () => {
        expect(titleLanguageOptions([
            {}, { originalLanguage: '' }, { originalLanguage: 'xx' }, { originalLanguage: 'zz' },
            { originalLanguage: 'en-US' }, { originalLanguage: '<script>' },
        ])).toEqual([]);
        expect(normalizeTitleLanguage(null)).toBeUndefined();
        expect(normalizeTitleLanguage(123)).toBeUndefined();
        expect(normalizeTitleLanguage(' EN ')).toBe('en');
    });
});
