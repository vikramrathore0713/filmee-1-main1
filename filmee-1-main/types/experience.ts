export type CinemaFormat =
    | 'STANDARD'
    | 'STANDARD_LASER'
    | 'IMAX'
    | 'IMAX_XENON'
    | 'IMAX_LASER'
    | 'IMAX_GT_LASER'
    | 'IMAX_70MM'
    | 'DOLBY_CINEMA'
    | '70MM'
    | '35MM'
    | 'HDR_BY_BARCO'
    | 'ULTRA_AVX'
    | 'RPX'
    | 'XD'
    | 'PXL'
    | 'ICE'
    | 'ONYX'
    | 'EPIQ'
    | 'EPIQ_LUXON'
    | 'SCREENX'
    | '4DX'
    | 'D_BOX'
    | 'OTHER_PLF';

export type ExperienceConfidence = 'official' | 'verified' | 'multiple_sources' | 'community_verified';

export interface MoviePresentation {
    id: string;
    movieId: string;
    movieTitle?: string;
    moviePoster?: string;
    releaseDate?: string;
    standardAspectRatio?: string;
    imaxRelease?: boolean;
    filmedForImax?: boolean;
    imaxDmr?: boolean;
    imaxExpandedPresentation?: boolean;
    imaxExpandedRatio?: '1.43:1' | '1.90:1' | string;
    imaxExpandedDurationMinutes?: number;
    imax70mmRelease?: boolean;
    standard70mmRelease?: boolean;
    release35mm?: boolean;
    dolbyCinemaRelease?: boolean;
    dolbyVisionTheatrical?: boolean;
    dolbyAtmosTheatrical?: boolean;
    hdrPresentation?: boolean;
    hdrType?: string;
    hfr?: boolean;
    hfrFps?: number;
    presentation3d?: boolean;
    imax3d?: boolean;
    dcpResolution?: string;
    digitalIntermediateResolution?: string;
    cameraSystems?: string[];
    technicalNotes?: string[];
    announcedFormats?: CinemaFormat[];
    listingStatus?: 'now_playing' | 'coming_soon' | 'historical';
    confidence?: ExperienceConfidence;
    lastVerifiedAt?: string;
}

export interface Theater {
    id: string;
    name: string;
    operator?: string;
    address?: string;
    city: string;
    stateOrProvince?: string;
    postalCode?: string;
    country: string;
    latitude?: number;
    longitude?: number;
    website?: string;
    active: boolean;
    lastVerifiedAt?: string;
}

export interface AuditoriumCapabilities {
    id: string;
    theaterId: string;
    screenName?: string;
    screenNumber?: string;
    marketingFormat?: string;
    screenWidth?: number;
    screenHeight?: number;
    screenDimensionsUnit?: 'm' | 'ft';
    screenAspectRatio?: string;
    projectionType?: string;
    projectorModel?: string;
    projectorCount?: number;
    projectionResolution?: string;
    imaxType?: string;
    imaxGt?: boolean;
    imaxLaser?: boolean;
    imax1570?: boolean;
    maximumImaxRatio?: string;
    dolbyCinema?: boolean;
    dolbyVision?: boolean;
    dolbyAtmos?: boolean;
    hdr?: boolean;
    hdrType?: string;
    cinemaLed?: boolean;
    screenx?: boolean;
    fourDx?: boolean;
    film70mm5Perf?: boolean;
    film70mm15Perf?: boolean;
    film35mm?: boolean;
    hfrCapability?: number;
    audioConfiguration?: string;
    confidence?: ExperienceConfidence;
    lastVerifiedAt?: string;
}

export interface CinemaScreening {
    id: string;
    movieId: string;
    theaterId: string;
    auditoriumId?: string;
    localDate: string;
    localTime: string;
    format: CinemaFormat;
    originalFormatLabel?: string;
    formatTags?: string[];
    language?: string;
    subtitles?: string;
    dimension?: '2D' | '3D';
    ticketUrl?: string;
    sourceId: string;
    scrapedAt: string;
    expiresAt: string;
}

export interface TechnicalSourceRecord {
    id: string;
    entityType: 'movie_presentation' | 'theater' | 'auditorium' | 'screening';
    entityId: string;
    fieldName: string;
    sourceUrl: string;
    sourceName: string;
    sourceType: 'format_owner' | 'operator' | 'studio' | 'manufacturer' | 'trade' | 'specialist' | 'community';
    verifiedAt?: string;
    scrapedAt: string;
    confidence: ExperienceConfidence;
}

export interface FormatRecommendation {
    format: CinemaFormat;
    label: string;
    tier: 'Best Experience' | 'Excellent Alternative' | 'Great Alternative' | 'Good Alternative';
    summary: string;
    details: string[];
    why: string;
}

export interface EnrichedScreening extends CinemaScreening {
    theater?: Theater;
    auditorium?: AuditoriumCapabilities;
    compatibilityReason?: string;
}

export interface MovieExperienceData {
    presentation: MoviePresentation;
    recommendations: FormatRecommendation[];
    screenings: EnrichedScreening[];
    sources: TechnicalSourceRecord[];
}

export interface ExperienceCatalogMovie {
    id: string;
    title: string;
    poster?: string;
    backdrop?: string;
    releaseDate?: string;
    presentation: MoviePresentation;
    recommendation: FormatRecommendation;
}

export interface VerifiedWeeklyPresentation {
    resolution?: string;
    aspectRatio?: string;
    audioFormats: string[];
    language?: string;
    subtitles?: string;
    runtime?: string;
    imaxPresentation?: string;
    filmPresentation?: string;
    otherVerifiedFormats?: string[];
    source: {
        name: string;
        verifiedAt: string;
        sourceUrl?: string;
    };
}

export interface WeeklyExperienceMovieRecord {
    id: string;
    title: string;
    posterPath?: string;
    backdropPath?: string;
    releaseDate?: string;
    theatricalWeekStart: string;
    presentationData: VerifiedWeeklyPresentation;
}

export interface WeeklyExperienceSnapshot {
    generatedAt: string;
    movies: WeeklyExperienceMovieRecord[];
}

export interface BookingRecommendation {
    label: string;
    instruction: string;
}

export interface WeeklyExperienceMovie extends WeeklyExperienceMovieRecord {
    poster?: string;
    backdrop?: string;
    recommendation: BookingRecommendation;
    dcpSummary: string;
}

export interface WeeklyExperienceCatalog {
    weekStart: string;
    weekEnd: string;
    movies: WeeklyExperienceMovie[];
}
