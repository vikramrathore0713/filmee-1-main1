import { fetchTMDB } from './tmdbService';

export type ContextualTitleResult = Record<string, any> & {
    id: string | number;
    media_type: 'movie' | 'tv';
    search_context_person?: string;
};

const normalizeSearchText = (value: string): string => value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

type QueryPartition = { personQuery: string; titleQuery: string };

export function getPersonTitlePartitions(query: string): QueryPartition[] {
    const words = query.trim().split(/\s+/).filter(Boolean);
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
            const key = `${normalizeSearchText(candidate.personQuery)}|${normalizeSearchText(candidate.titleQuery)}`;
            if (!candidate.personQuery || !candidate.titleQuery || seen.has(key)) return;
            seen.add(key);
            partitions.push(candidate);
        });
    }

    return partitions;
}

const getCreditTitle = (credit: any): string => credit.media_type === 'tv'
    ? (credit.name || credit.original_name || '')
    : (credit.title || credit.original_title || '');

const titleMatchScore = (title: string, requestedTitle: string): number | null => {
    const normalizedTitle = normalizeSearchText(title);
    const normalizedRequest = normalizeSearchText(requestedTitle);
    if (!normalizedTitle || !normalizedRequest) return null;
    if (normalizedTitle === normalizedRequest) return 0;
    if (normalizedTitle.startsWith(normalizedRequest)) return 1;

    const requestedTokens = normalizedRequest.split(' ');
    if (requestedTokens.every((token) => normalizedTitle.includes(token))) return 2;
    return null;
};

/**
 * Resolve natural-language combinations such as "Shah Rukh Khan King" or
 * "Mission Impossible Tom Cruise" into titles from that person's credits.
 * Only exact person-name matches are accepted so ordinary multi-word title
 * searches are not accidentally reinterpreted.
 */
export async function searchTitlesWithPersonContext(
    query: string,
    options: { limit?: number; signal?: AbortSignal } = {},
): Promise<ContextualTitleResult[]> {
    const limit = options.limit ?? 10;

    for (const partition of getPersonTitlePartitions(query)) {
        const people = await fetchTMDB('/search/person', { query: partition.personQuery }, options.signal);
        const exactPerson = (people.results || []).find((person: any) => (
            normalizeSearchText(person.name || '') === normalizeSearchText(partition.personQuery)
        ));
        if (!exactPerson) continue;

        const credits = await fetchTMDB(`/person/${exactPerson.id}/combined_credits`, {}, options.signal);
        const sourceCredits = exactPerson.known_for_department === 'Acting'
            ? (credits.cast || [])
            : [...(credits.cast || []), ...(credits.crew || [])];
        const seen = new Set<string>();

        return sourceCredits
            .map((credit: any) => ({ credit, score: titleMatchScore(getCreditTitle(credit), partition.titleQuery) }))
            .filter(({ credit, score }: { credit: any; score: number | null }) => (
                score !== null && (credit.media_type === 'movie' || credit.media_type === 'tv')
            ))
            .sort((left: any, right: any) => (
                left.score - right.score
                || Number(right.credit.popularity || 0) - Number(left.credit.popularity || 0)
            ))
            .filter(({ credit }: { credit: any }) => {
                const key = `${credit.media_type}:${credit.id}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            })
            .slice(0, limit)
            .map(({ credit }: { credit: any }) => ({
                ...credit,
                search_context_person: exactPerson.name,
            }));
    }

    return [];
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
