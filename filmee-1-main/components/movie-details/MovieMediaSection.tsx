import React, { useId, useState } from 'react';
import { Image as ImageIcon, Play } from 'lucide-react';

export interface MovieMediaVideo {
    key: string;
    name: string;
    thumbnailUrl?: string | null;
    site?: string;
}

export interface MovieMediaPhoto {
    id?: string | number;
    imageUrl: string;
    alt?: string;
    orientation?: 'landscape' | 'portrait';
    kind?: 'backdrop' | 'poster' | 'photo';
}

export interface MovieMediaSectionProps {
    videos?: readonly MovieMediaVideo[];
    photos?: readonly MovieMediaPhoto[];
    onSelectVideo?: (video: MovieMediaVideo, index: number) => void;
    onSelectPhoto?: (photo: MovieMediaPhoto, index: number) => void;
    maxVideos?: number;
    maxPhotos?: number;
    title?: string;
}

type MediaTab = 'videos' | 'photos';
type PhotoFilter = 'all' | 'backdrops' | 'posters';

export function MovieMediaSection({
    videos = [],
    photos = [],
    onSelectVideo,
    onSelectPhoto,
    maxVideos = 6,
    maxPhotos = photos.length,
    title = 'Media',
}: MovieMediaSectionProps) {
    const [requestedTab, setRequestedTab] = useState<MediaTab>('videos');
    const [photoFilter, setPhotoFilter] = useState<PhotoFilter>('all');
    const id = useId();
    const visibleVideos = videos.slice(0, Math.max(0, maxVideos));
    const backdrops = photos.filter(photo => photo.kind === 'backdrop' || (!photo.kind && photo.orientation === 'landscape'));
    const posters = photos.filter(photo => photo.kind === 'poster' || (!photo.kind && photo.orientation === 'portrait'));
    const activePhotoFilter: PhotoFilter = photoFilter === 'backdrops' && backdrops.length > 0
        ? 'backdrops'
        : photoFilter === 'posters' && posters.length > 0
            ? 'posters'
            : 'all';
    const filteredPhotos = activePhotoFilter === 'backdrops'
        ? backdrops
        : activePhotoFilter === 'posters'
            ? posters
            : photos;
    const [photoLimit, setPhotoLimit] = useState(64);
    const visiblePhotos = filteredPhotos.slice(0, Math.min(photoLimit, Math.max(0, maxPhotos)));
    const hasVideos = visibleVideos.length > 0;
    const hasPhotos = photos.length > 0;
    const hasPhotoFilters = backdrops.length > 0 && posters.length > 0;

    if (!hasVideos && !hasPhotos) return null;

    const activeTab: MediaTab = requestedTab === 'videos' && hasVideos
        ? 'videos'
        : requestedTab === 'photos' && hasPhotos
            ? 'photos'
            : hasVideos
                ? 'videos'
                : 'photos';

    const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, tab: MediaTab) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;

        const tabs = Array.from(
            event.currentTarget.closest('[role="tablist"]')?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
        );
        const currentIndex = tabs.indexOf(event.currentTarget);
        if (currentIndex < 0 || tabs.length < 2) return;

        event.preventDefault();
        const nextIndex = event.key === 'Home'
            ? 0
            : event.key === 'End'
                ? tabs.length - 1
                : event.key === 'ArrowRight'
                    ? (currentIndex + 1) % tabs.length
                    : (currentIndex - 1 + tabs.length) % tabs.length;
        const nextTab = tabs[nextIndex]?.dataset.mediaTab as MediaTab | undefined;

        if (nextTab && nextTab !== tab) setRequestedTab(nextTab);
        tabs[nextIndex]?.focus();
    };

    const renderTab = (tab: MediaTab, label: string, count: number) => {
        const selected = activeTab === tab;

        return (
            <button
                key={tab}
                id={`${id}-${tab}-tab`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`${id}-panel`}
                tabIndex={selected ? 0 : -1}
                data-media-tab={tab}
                onClick={() => setRequestedTab(tab)}
                onKeyDown={(event) => handleTabKeyDown(event, tab)}
                className={`pressable min-h-10 rounded-full px-3 text-xs font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary ${
                    selected
                        ? 'bg-foreground text-background'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
            >
                {label}
                <span className={`ml-1.5 tabular-nums ${selected ? 'opacity-70' : 'opacity-60'}`}>{count}</span>
            </button>
        );
    };

    return (
        <section aria-labelledby={`${id}-heading`}>
            <div className="mb-3 flex min-h-11 items-center justify-between gap-3">
                <h2 id={`${id}-heading`} className="text-lg font-bold tracking-[-0.02em] text-foreground sm:text-xl">
                    {title}
                </h2>
                <div
                    role="tablist"
                    aria-label="Movie media"
                    className="flex items-center rounded-full bg-muted/60 p-0.5"
                >
                    {hasVideos ? renderTab('videos', 'Videos', visibleVideos.length) : null}
                    {hasPhotos ? renderTab('photos', 'Photos', Math.min(filteredPhotos.length, Math.max(0, maxPhotos))) : null}
                </div>
            </div>

            {activeTab === 'videos' ? (
                <div
                    id={`${id}-panel`}
                    role="tabpanel"
                    aria-labelledby={`${id}-videos-tab`}
                    tabIndex={0}
                    className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-primary sm:mx-0 sm:px-0"
                >
                    {visibleVideos.map((video, index) => {
                        const thumbnailUrl = video.thumbnailUrl
                            || (video.site?.toLowerCase() === 'youtube' || !video.site
                                ? `https://img.youtube.com/vi/${video.key}/hqdefault.jpg`
                                : null);
                        const videoContent = (
                            <>
                                <span className="relative block aspect-video overflow-hidden rounded-xl bg-muted">
                                    {thumbnailUrl ? (
                                        <img
                                            src={thumbnailUrl}
                                            alt=""
                                            loading="lazy"
                                            decoding="async"
                                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.025]"
                                        />
                                    ) : (
                                        <span className="flex h-full w-full items-center justify-center text-muted-foreground">
                                            <ImageIcon className="h-8 w-8" aria-hidden="true" />
                                        </span>
                                    )}
                                    <span className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/5" aria-hidden="true" />
                                    <span className="absolute bottom-2 left-2 flex h-9 w-9 items-center justify-center rounded-full bg-white text-black shadow-lg" aria-hidden="true">
                                        <Play className="ml-0.5 h-4 w-4 fill-current" />
                                    </span>
                                </span>
                                <span className="mt-2 block truncate text-[13px] font-semibold text-foreground">{video.name}</span>
                            </>
                        );
                        const className = "group w-[min(78vw,300px)] shrink-0 snap-start text-left outline-none";

                        return onSelectVideo ? (
                            <button
                                key={`${video.key}-${index}`}
                                type="button"
                                className={`${className} rounded-xl focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background`}
                                onClick={() => onSelectVideo(video, index)}
                                aria-label={`Play ${video.name}`}
                            >
                                {videoContent}
                            </button>
                        ) : (
                            <article key={`${video.key}-${index}`} className={className}>{videoContent}</article>
                        );
                    })}
                </div>
            ) : (
                <div
                    id={`${id}-panel`}
                    role="tabpanel"
                    aria-labelledby={`${id}-photos-tab`}
                    tabIndex={0}
                    className="outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                    {hasPhotoFilters ? (
                        <div className="mb-3 flex items-center gap-1 overflow-x-auto" aria-label="Photo type">
                            {([
                                ['all', 'All', Math.min(photos.length, Math.max(0, maxPhotos))],
                                ['backdrops', 'Backdrops', Math.min(backdrops.length, Math.max(0, maxPhotos))],
                                ['posters', 'Posters', Math.min(posters.length, Math.max(0, maxPhotos))],
                            ] as const).map(([value, label, count]) => (
                                <button
                                    key={value}
                                    type="button"
                                    aria-pressed={activePhotoFilter === value}
                                    onClick={() => setPhotoFilter(value)}
                                    className={`pressable min-h-9 shrink-0 rounded-full px-3 text-[11px] font-bold outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                        activePhotoFilter === value ? 'bg-primary/12 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                    }`}
                                >
                                    {label}
                                    <span className="ml-1.5 tabular-nums opacity-55">
                                        {count}
                                    </span>
                                </button>
                            ))}
                        </div>
                    ) : null}

                    <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0">
                        {visiblePhotos.map((photo, index) => {
                            const isPortrait = photo.orientation === 'portrait';
                            const photoContent = (
                                <img
                                    src={photo.imageUrl}
                                    alt={photo.alt || `${title} photo ${index + 1}`}
                                    loading="lazy"
                                    decoding="async"
                                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.025]"
                                />
                            );
                            const className = `group shrink-0 snap-start overflow-hidden rounded-xl bg-muted text-left outline-none ${
                                isPortrait ? 'aspect-[2/3] w-[112px]' : 'aspect-video w-[min(78vw,300px)]'
                            }`;

                            return onSelectPhoto ? (
                                <button
                                    key={photo.id ?? `${photo.imageUrl}-${index}`}
                                    type="button"
                                    className={`${className} focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background`}
                                    data-poster-pressable={photo.kind === 'poster' || (!photo.kind && photo.orientation === 'portrait') || undefined}
                                    onClick={() => onSelectPhoto(photo, index)}
                                    aria-label={`Open ${photo.alt || `photo ${index + 1}`}`}
                                >
                                    {photoContent}
                                </button>
                            ) : (
                                <figure key={photo.id ?? `${photo.imageUrl}-${index}`} className={className}>{photoContent}</figure>
                            );
                        })}
                        {photoLimit < Math.min(filteredPhotos.length, maxPhotos) && (
                            <button
                                type="button"
                                className="pressable shrink-0 snap-start rounded-xl bg-muted px-5 text-sm font-semibold"
                                onClick={() => setPhotoLimit(limit => limit + 64)}
                            >
                                Show more photos
                            </button>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
}

export default MovieMediaSection;
