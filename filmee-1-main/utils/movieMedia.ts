import { resolveMovieRelease, type MovieReleaseMetadata } from './movieRelease';

// TMDB otherwise returns only English videos, even on an Indian title.
// Leave the image language unrestricted so text-free stills are included.
export const TITLE_MEDIA_PARAMS = {
    append_to_response: 'credits,videos,images,changes',
    include_video_language: 'en,hi,ta,te,kn,ml,pa,null',
};

interface Video {
    name: string;
    key: string;
    site: string;
    type: string;
    official?: boolean;
    published_at?: string;
    iso_639_1?: string;
}
interface Artwork {
    file_path: string;
    iso_639_1?: string | null;
    width?: number;
    aspect_ratio?: number;
}
interface ImageChange {
    action: string;
    time: string;
    value?: { backdrop?: Artwork; poster?: Artwork };
}
interface TitleMedia extends MovieReleaseMetadata {
    original_language?: string;
    backdrop_path?: string;
    videos?: { results: Video[] };
    images?: { logos?: Artwork[]; backdrops?: Artwork[]; posters?: Artwork[] };
    changes?: { changes?: { key: string; items: ImageChange[] }[] };
}

function preferredVideos(videos: Video[], original?: string) {
    const rank = (v: Video) => v.type === 'Trailer' ? 2 : v.type === 'Teaser' ? 1 : 0;
    const published = (v: Video) => Date.parse(v.published_at || '') || 0;
    const ordered = videos.filter(v => v.site === 'YouTube' && v.key &&
        (!original || !v.iso_639_1 || v.iso_639_1 === 'en' || v.iso_639_1 === original))
        .sort((a, b) => rank(b) - rank(a)
            || Number(!!b.official) - Number(!!a.official)
            || published(b) - published(a)
            || Number(b.iso_639_1 === original) - Number(a.iso_639_1 === original));
    const seen = new Set<string>();
    return ordered.filter(v => {
        if (seen.has(v.key)) return false;
        seen.add(v.key);
        return true;
    });
}

// Changes supply dates only. Never show deleted or unlisted artwork from the log.
export function prepareTitleMedia<T extends TitleMedia>(data: T, isTv: boolean) {
    const { changes, ...title } = data;
    const added = new Map<string, string>();
    const edits = changes?.changes?.find(group => group.key === 'images')?.items || [];
    for (const edit of edits) {
        if (edit.action !== 'added') continue;
        const path = edit.value?.backdrop?.file_path || edit.value?.poster?.file_path;
        // TMDB timestamps are fixed-width UTC, so sorting is timezone independent.
        if (path && edit.time > (added.get(path) || '')) added.set(path, edit.time);
    }
    const recentFirst = (items: Artwork[] = []) => [...items].sort((a, b) =>
        (added.get(b.file_path) || '').localeCompare(added.get(a.file_path) || ''));
    const backdrops = recentFirst(data.images?.backdrops);
    const hero = !isTv && resolveMovieRelease(data).isUnreleased
        ? backdrops.find(image => added.has(image.file_path) && image.iso_639_1 === null
            && (image.width || 0) >= 1280 && (image.aspect_ratio || 0) >= 1.6)
        : undefined;
    return {
        ...title,
        backdrop_path: hero?.file_path || data.backdrop_path,
        images: { ...data.images, logos: data.images?.logos || [], backdrops, posters: recentFirst(data.images?.posters) },
        videos: { results: preferredVideos(data.videos?.results || [], data.original_language) },
    };
}
