import { fetchResource, withDeadline } from '../utils/asyncRequest';

export type CinephileListId =
    | 'imax-movies'
    | 'indian-imax-dmr'
    | 'indian-dolby-cinema'
    | 'indian-hdr-barco'
    | 'imax-cinemas-india'
    | 'flat-screens-india'
    | 'biggest-screens-india';

export interface CinephileListDefinition {
    id: CinephileListId;
    title: string;
    shortTitle: string;
    description: string;
    category: 'Movies' | 'Cinemas';
    csvUrl: string;
    sourceUrl: string;
}

export interface CinephileDataset {
    definition: CinephileListDefinition;
    headers: string[];
    rows: Record<string, string>[];
    lastModified?: string;
}

const SOURCE_ORIGIN = 'https://shreytyagi.com';

export const CINEPHILE_LISTS: CinephileListDefinition[] = [
    {
        id: 'imax-movies',
        title: 'IMAX Movie Presentations',
        shortTitle: 'IMAX Movies',
        description: 'Filming and formatting programs, theatrical ratios, and home-media ratios.',
        category: 'Movies',
        csvUrl: `${SOURCE_ORIGIN}/data/imaxmovies.csv`,
        sourceUrl: `${SOURCE_ORIGIN}/lists/imaxmovies.html`,
    },
    {
        id: 'indian-imax-dmr',
        title: 'Indian IMAX DMR Releases',
        shortTitle: 'Indian IMAX DMR',
        description: 'Indian movies remastered and released through the IMAX DMR program.',
        category: 'Movies',
        csvUrl: `${SOURCE_ORIGIN}/data/indianimaxdmrmovies.csv`,
        sourceUrl: `${SOURCE_ORIGIN}/lists/indianimaxdmrmovies.html`,
    },
    {
        id: 'indian-dolby-cinema',
        title: 'Indian Dolby Cinema Releases',
        shortTitle: 'Dolby Cinema',
        description: 'Indian movies graded for Dolby Cinema HDR presentations and their ratios.',
        category: 'Movies',
        csvUrl: `${SOURCE_ORIGIN}/data/indiandolbycinemamovies.csv`,
        sourceUrl: `${SOURCE_ORIGIN}/lists/indiandolbycinemamovies.html`,
    },
    {
        id: 'indian-hdr-barco',
        title: 'Indian HDR by Barco Releases',
        shortTitle: 'HDR by Barco',
        description: 'Indian movies with a verified HDR by Barco theatrical release.',
        category: 'Movies',
        csvUrl: `${SOURCE_ORIGIN}/data/indianhdrbybarcomovies.csv`,
        sourceUrl: `${SOURCE_ORIGIN}/lists/indianhdrbybarcomovies.html`,
    },
    {
        id: 'imax-cinemas-india',
        title: 'IMAX Cinemas of India',
        shortTitle: 'IMAX Cinemas',
        description: 'Venue, city, projector generation, and audio configuration.',
        category: 'Cinemas',
        csvUrl: `${SOURCE_ORIGIN}/data/imaxcinemasofindia.csv`,
        sourceUrl: `${SOURCE_ORIGIN}/lists/imaxcinemasofindia.html`,
    },
    {
        id: 'flat-screens-india',
        title: 'Flat Cinema Screens of India',
        shortTitle: 'Flat Screens',
        description: '1.85:1 and 1.90:1 auditoriums suited to flat and taller presentations.',
        category: 'Cinemas',
        csvUrl: `${SOURCE_ORIGIN}/data/flatscreensofindia.csv`,
        sourceUrl: `${SOURCE_ORIGIN}/lists/flatscreensofindia.html`,
    },
    {
        id: 'biggest-screens-india',
        title: 'Biggest Cinema Screens of India',
        shortTitle: 'Biggest Screens',
        description: 'Verified screen width, height, and total surface area.',
        category: 'Cinemas',
        csvUrl: `${SOURCE_ORIGIN}/data/biggestscreensofindia.csv`,
        sourceUrl: `${SOURCE_ORIGIN}/lists/biggestscreensofindia.html`,
    },
];

const datasetCache = new Map<CinephileListId, Promise<CinephileDataset>>();
const datasets = new Map<CinephileListId, CinephileDataset>();
export const readCinephileDatasetCache = (id: CinephileListId) => datasets.get(id);

export function parseCsv(csv: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let quoted = false;

    for (let index = 0; index < csv.length; index += 1) {
        const character = csv[index];
        const next = csv[index + 1];
        if (character === '"' && quoted && next === '"') {
            field += '"';
            index += 1;
        } else if (character === '"') {
            quoted = !quoted;
        } else if (character === ',' && !quoted) {
            row.push(field.trim());
            field = '';
        } else if ((character === '\n' || character === '\r') && !quoted) {
            if (character === '\r' && next === '\n') index += 1;
            row.push(field.trim());
            if (row.some(Boolean)) rows.push(row);
            row = [];
            field = '';
        } else {
            field += character;
        }
    }

    row.push(field.trim());
    if (row.some(Boolean)) rows.push(row);
    return rows;
}

export async function getCinephileDataset(id: CinephileListId, signal?: AbortSignal): Promise<CinephileDataset> {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const definition = CINEPHILE_LISTS.find((item) => item.id === id);
    if (!definition) throw new Error(`Unknown cinephile list: ${id}`);

    if (!datasetCache.has(id)) {
        // A shared source belongs to the list, rather than its first tab/viewer.
        datasetCache.set(id, fetchResource(definition.csvUrl, async response => ({ text: await response.text(), lastModified: response.headers.get('last-modified') }), { cache: 'default' }).then(response => {
            const parsed = parseCsv(response.text);
            const headers = parsed[0] || [];
            const rows = parsed.slice(1).map((values) => Object.fromEntries(
                headers.map((header, index) => [header, values[index] || '']),
            ));
            const dataset = {
                definition,
                headers,
                rows,
                lastModified: response.lastModified || undefined,
            };
            datasets.set(id, dataset);
            return dataset;
        }).catch((error) => {
            datasetCache.delete(id);
            throw error;
        }));
    }

    return withDeadline(datasetCache.get(id)!, { signal });
}
