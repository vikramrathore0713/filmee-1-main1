import { fetchTMDB } from './tmdbService';

/** Older movie tags contain only a poster. Recover public landscape artwork
 * without rewriting the dialog or making posting depend on another request. */
export async function fetchTaggedTitleBackdrop(id: string, mediaType: 'movie' | 'tv', signal?: AbortSignal): Promise<string | undefined> {
    if (!/^\d+$/.test(id)) return undefined;
    const details = await fetchTMDB(`/${mediaType}/${id}`, { append_to_response: 'images' }, signal);
    const path = details.backdrop_path || details.images?.backdrops?.find((image: {
        file_path?: string; aspect_ratio?: number; width?: number; height?: number;
    }) => image.file_path && (image.aspect_ratio ?? (image.width && image.height ? image.width / image.height : 16 / 9)) > 1)?.file_path;
    return path ? `https://image.tmdb.org/t/p/w1280${path}` : undefined;
}
