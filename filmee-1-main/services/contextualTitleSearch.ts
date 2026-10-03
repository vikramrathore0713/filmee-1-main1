import { fetchTMDB } from './tmdbService';
import { expandSearchAliases, isKnownPersonName, isKnownPersonQuery, personNamesMatch, titleMatchRank } from './searchRelevance';

export type ContextualTitleResult = Record<string, any> & {
    id: string | number;
    media_type: 'movie' | 'tv';
    search_context_person?: string;
    search_context_rank?: number;
};

type QueryPartition = { personQuery: string; titleQuery: string };

export function getPersonTitlePartitions(query: string): QueryPartition[] {
    if (isKnownPersonQuery(query)) return [];
    const words = expandSearchAliases(query).replace(/['’]s\b/gi, '').trim().split(/\s+/).filter(Boolean);
    if (words.length < 2) return [];

    const partitions: QueryPartition[] = [];
    const seen = new Set<string>();

    for (let personWordCount = Math.min(4, words.length - 1); personWordCount >= 1; personWordCount -= 1) {
        const candidates = [
            {
                personQuery: words.slice(0, personWordCount).join(' '),
                titleQuery: words.slice(personWordCount).join(' '),
            },
            {
                personQuery: words.slice(words.length - personWordCount).join(' '),
                titleQuery: words.slice(0, words.length - personWordCount).join(' '),
            },
        ];

        candidates.forEach((candidate) => {
            const key = `${candidate.personQuery.toLowerCase()}|${candidate.titleQuery.toLowerCase()}`;
            if (!candidate.personQuery || !candidate.titleQuery || seen.has(key)) return;
            seen.add(key);
            partitions.push(candidate);
        });
    }

    const known = partitions.filter(partition => isKnownPersonName(partition.personQuery));
    return known.length ? known : partitions.slice(0, 8);

}

const getCreditTitle = (credit: any): string => credit.media_type === 'tv'
    ? (credit.name || credit.original_name || '')
    : (credit.title || credit.original_title || '');

const titleVariants = (query: string): string[] => {
    let clean = query.trim();
    const edge = /^(?:with|starring|by|of|movies?|films?|series|tv show)\s+|\s+(?:with|starring|by|of|movies?|films?|series|tv show)$/gi;
    while (clean !== clean.replace(edge, '').trim()) clean = clean.replace(edge, '').trim();
    return [query, clean].filter(Boolean);
};

/** Verify the person and their credits; never infer an actor association from a title alone. */
export async function searchTitlesWithPersonContext(
    query: string,
    options: { limit?: number; signal?: AbortSignal } = {},
): Promise<ContextualTitleResult[]> {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const partitions = getPersonTitlePartitions(query);
    const matches = await Promise.all(partitions.map(async partition => {
        try {
            const people = await fetchTMDB('/search/person', { query: partition.personQuery, include_adult: 'false' }, options.signal);
            const exactPerson = (people.results || []).filter((person: any) => personNamesMatch(person.name || '', partition.personQuery))
                .sort((left: any, right: any) => Number(Boolean(right.profile_path)) - Number(Boolean(left.profile_path)) || Number(right.popularity || 0) - Number(left.popularity || 0))[0];
            if (!exactPerson) return [];
            const credits = await fetchTMDB(`/person/${exactPerson.id}/combined_credits`, {}, options.signal);
            const source = exactPerson.known_for_department === 'Acting' ? (credits.cast || []) : [...(credits.cast || []), ...(credits.crew || [])];
            const variants = titleVariants(partition.titleQuery);
            const seen = new Set<string>();
            return source.map((credit: any) => ({
                credit,
                score: Math.min(...variants.map((title, index) => Math.min(
                    titleMatchRank(getCreditTitle(credit), title),
                    titleMatchRank(credit.original_title || credit.original_name || '', title),
                ) + index * 0.1)),
            })).filter(({ credit, score }: any) => score < 4 && (credit.media_type === 'movie' || credit.media_type === 'tv'))
                .sort((left: any, right: any) => left.score - right.score || Number(right.credit.popularity || 0) - Number(left.credit.popularity || 0))
                .filter(({ credit }: any) => {
                    const key = `${credit.media_type}:${credit.id}`;
                    if (seen.has(key)) return false;
                    seen.add(key);
                    return true;
                }).slice(0, options.limit ?? 10)
                .map(({ credit, score }: any) => ({ ...credit, search_context_person: exactPerson.name, search_context_rank: score }));
        } catch (error) {
            if (options.signal?.aborted) throw error;
            return [];
        }
    }));
    return matches.find(results => results.length > 0) ?? [];
}

export function mergeContextualTitleResults(
    contextual: ContextualTitleResult[],
    direct: any[],
    limit: number,
): any[] {
    const seen = new Set<string>();
    return [...contextual, ...direct].filter((result) => {
        const mediaType = result.media_type || (result.first_air_date ? 'tv' : 'movie');
        const key = `${mediaType}:${result.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    }).slice(0, limit);
}
