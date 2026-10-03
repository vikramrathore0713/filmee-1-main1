export const normalizeSearchText = (value: string): string => value
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');

// Only established, unambiguous nicknames belong here. Full names are resolved
// from catalogue people/credits rather than a list of hard-coded movie IDs.
const PERSON_ALIASES = [
    { name: 'Shah Rukh Khan', aliases: ['shahrukh khan', 'srk', 's r k', 'king khan'] },
    { name: 'Robert Downey Jr', aliases: ['robert downey junior', 'rdj'] },
    { name: 'Amitabh Bachchan', aliases: ['big b'] },
];
const aliases = PERSON_ALIASES.flatMap(person => [person.name.toLowerCase(), ...person.aliases].map(alias => ({ alias, name: person.name })))
    .sort((left, right) => right.alias.length - left.alias.length);
const aliasPattern = new RegExp(`(^|[^\\p{L}\\p{N}])(${aliases.map(({ alias }) => alias.replace(/ /g, '\\s+')).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'giu');

export function expandSearchAliases(raw: string): string {
    let query = raw.trim().replace(/\s+/g, ' ');
    // Replace each span once so a canonical name cannot be expanded again.
    query = query.replace(aliasPattern, (_match, boundary, alias) => (
        boundary + aliases.find(item => item.alias === normalizeSearchText(alias))!.name
    ));
    return query;
}

export function isKnownPersonQuery(raw: string): boolean {
    return PERSON_ALIASES.some(person => normalizeSearchText(person.name) === normalizeSearchText(expandSearchAliases(raw)));
}

export function isKnownPersonName(raw: string): boolean {
    return PERSON_ALIASES.some(person => normalizeSearchText(person.name) === normalizeSearchText(raw));
}

export function personNamesMatch(left: string, right: string): boolean {
    return normalizeSearchText(expandSearchAliases(left)).replace(/ /g, '') === normalizeSearchText(expandSearchAliases(right)).replace(/ /g, '');
}

export function titleMatchRank(title: string, query: string): number {
    const normalized = normalizeSearchText(title);
    const requested = normalizeSearchText(query);
    if (!requested) return 4;
    if (normalized === requested) return 0;
    if (normalized.startsWith(`${requested} `)) return 1;
    const tokens = normalized.split(' ');
    if (requested.split(' ').every(token => tokens.includes(token))) return 2;
    return 4;
}

export function rankSearchResults<T extends Record<string, any>>(results: T[], rawQuery: string): T[] {
    const query = expandSearchAliases(rawQuery);
    const seen = new Set<string>();
    const scores = new Map<T, number>();
    const score = (result: T) => {
        if (!scores.has(result)) scores.set(result, result.search_context_person ? -3 + Number(result.search_context_rank || 0) / 4
            : result.media_type === 'person' && personNamesMatch(result.name || '', query) ? -1
                : titleMatchRank(result.title || result.name || '', query));
        return scores.get(result)!;
    };
    return results.filter(result => {
        const key = `${result.media_type || (result.first_air_date ? 'tv' : 'movie')}:${result.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    }).sort((left, right) => {
        const relevance = score(left) - score(right);
        if (relevance) return relevance;
        const art = Number(Boolean(right.poster_path || right.profile_path)) - Number(Boolean(left.poster_path || left.profile_path));
        if (art) return art;
        // For an exact title, recent/upcoming versions come before old namesakes.
        if (score(left) === 0 || (left.search_context_person && Number(left.search_context_rank || 0) < 1)) {
            const dates = String(right.release_date || right.first_air_date || '').localeCompare(String(left.release_date || left.first_air_date || ''));
            if (dates) return dates;
        }
        return Number(right.popularity || 0) - Number(left.popularity || 0);
    });
}
