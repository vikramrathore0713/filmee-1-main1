/** TMDB provides original-language codes even when title text is translated. */
export function normalizeTitleLanguage(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const code = value.trim().toLowerCase();
    return /^[a-z]{2}$/.test(code) && code !== 'xx' ? code : undefined;
}

const languageNames = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });

export function titleLanguageOptions(titles: ReadonlyArray<{ originalLanguage?: string }>) {
    const codes = new Set(titles.map(title => normalizeTitleLanguage(title.originalLanguage)).filter(Boolean));
    return Array.from(codes).flatMap(code => {
        // TMDB uses "cn" for Cantonese, outside Intl's language-code registry.
        const label = code === 'cn' ? 'Cantonese' : languageNames.of(code!);
        return label ? [{ code: code!, label }] : [];
    }).sort((a, b) => a.label.localeCompare(b.label));
}
