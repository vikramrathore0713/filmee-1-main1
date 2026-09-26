import type { CinemaFormat, FormatRecommendation, MoviePresentation } from '../types/experience';

type RecommendationSeed = Omit<FormatRecommendation, 'tier'>;

const FORMAT_LABELS: Record<CinemaFormat, string> = {
    STANDARD: 'Standard',
    STANDARD_LASER: 'Standard Laser',
    IMAX: 'IMAX',
    IMAX_XENON: 'IMAX Xenon',
    IMAX_LASER: 'IMAX Laser',
    IMAX_GT_LASER: 'IMAX GT Dual Laser',
    IMAX_70MM: 'IMAX 70mm',
    DOLBY_CINEMA: 'Dolby Cinema',
    '70MM': '70mm Film',
    '35MM': '35mm Film',
    HDR_BY_BARCO: 'HDR by Barco',
    ULTRA_AVX: 'UltraAVX',
    RPX: 'RPX',
    XD: 'Cinemark XD',
    PXL: 'P[XL]',
    ICE: 'ICE',
    ONYX: 'ONYX Cinema LED',
    EPIQ: 'EPIQ',
    EPIQ_LUXON: 'EPIQ Luxon',
    SCREENX: 'ScreenX',
    '4DX': '4DX',
    D_BOX: 'D-BOX',
    OTHER_PLF: 'Premium Large Format',
};

export const getCinemaFormatLabel = (format: CinemaFormat): string => FORMAT_LABELS[format];

const addIfUnique = (target: RecommendationSeed[], recommendation: RecommendationSeed) => {
    if (!target.some((item) => item.format === recommendation.format)) target.push(recommendation);
};

export function buildFormatRecommendations(presentation: MoviePresentation): FormatRecommendation[] {
    const recommendations: RecommendationSeed[] = [];
    const expandedRatio = presentation.imaxExpandedRatio;
    const expandedDetail = expandedRatio ? `Expanded ${expandedRatio} IMAX presentation` : 'Expanded IMAX presentation';

    if (presentation.imax70mmRelease) {
        addIfUnique(recommendations, {
            format: 'IMAX_70MM',
            label: FORMAT_LABELS.IMAX_70MM,
            summary: expandedRatio === '1.43:1' ? 'Full 1.43:1 presentation on 15-perf film' : '15-perf 70mm film presentation',
            details: [
                '15-perf 70mm film projection',
                ...(expandedRatio ? [expandedDetail] : []),
            ],
            why: expandedRatio === '1.43:1'
                ? 'This release can preserve the film presentation and the full-height 1.43:1 IMAX image at a verified 15/70 auditorium.'
                : 'This movie has a verified IMAX 70mm release, making a genuine 15/70 screening a distinct film presentation.',
        });
    }

    if (presentation.imaxRelease && expandedRatio === '1.43:1') {
        addIfUnique(recommendations, {
            format: 'IMAX_GT_LASER',
            label: FORMAT_LABELS.IMAX_GT_LASER,
            summary: 'Full-height 1.43:1 digital IMAX presentation',
            details: ['Requires a verified 1.43-capable GT auditorium', 'Dual-laser presentation where advertised'],
            why: 'The movie includes a verified 1.43:1 IMAX presentation. A compatible GT auditorium can reproduce the taller frame digitally.',
        });
    }

    if (
        presentation.imaxRelease
        && (presentation.filmedForImax || presentation.imaxExpandedPresentation)
        && !recommendations.some((item) => item.format.startsWith('IMAX'))
    ) {
        addIfUnique(recommendations, {
            format: 'IMAX',
            label: FORMAT_LABELS.IMAX,
            summary: presentation.imaxExpandedPresentation
                ? 'Verified expanded IMAX presentation'
                : 'Filmed for IMAX presentation',
            details: [
                ...(presentation.imaxExpandedPresentation ? ['Expanded IMAX image; exact ratio not claimed'] : []),
                ...(presentation.filmedForImax ? ['Filmed for IMAX'] : []),
                'Choose a screening explicitly advertised as IMAX',
            ],
            why: presentation.imaxExpandedPresentation
                ? 'Official format information confirms an expanded IMAX presentation. Filmee leaves the exact ratio unspecified unless a source states it.'
                : 'This movie is officially identified as Filmed for IMAX, so a verified IMAX screening is the movie-specific premium presentation.',
        });
    }

    if (presentation.dolbyCinemaRelease || presentation.dolbyVisionTheatrical) {
        addIfUnique(recommendations, {
            format: 'DOLBY_CINEMA',
            label: FORMAT_LABELS.DOLBY_CINEMA,
            summary: presentation.dolbyVisionTheatrical ? 'Verified Dolby Vision theatrical presentation' : 'Verified Dolby Cinema release',
            details: [
                ...(presentation.dolbyVisionTheatrical ? ['Dolby Vision theatrical master'] : []),
                ...(presentation.dolbyAtmosTheatrical ? ['Dolby Atmos theatrical mix'] : []),
            ],
            why: presentation.dolbyVisionTheatrical
                ? 'The movie has a verified theatrical Dolby Vision presentation, making Dolby Cinema a meaningful image-quality option.'
                : 'The movie has an officially verified Dolby Cinema release.',
        });
    }

    if (presentation.standard70mmRelease) {
        addIfUnique(recommendations, {
            format: '70MM',
            label: FORMAT_LABELS['70MM'],
            summary: 'Verified 5-perf 70mm film presentation',
            details: ['Requires a screening explicitly advertised as 70mm film'],
            why: 'This movie has a verified standard 70mm release. The recommendation applies only to an actual film screening, not a digital show in a 70mm-capable theater.',
        });
    }

    if (presentation.imaxRelease && expandedRatio === '1.90:1') {
        addIfUnique(recommendations, {
            format: 'IMAX_LASER',
            label: FORMAT_LABELS.IMAX_LASER,
            summary: 'Expanded 1.90:1 IMAX presentation',
            details: ['Up to 1.90:1 expanded image', 'Choose a screening explicitly advertised as IMAX Laser'],
            why: 'The movie has a verified 1.90:1 IMAX presentation, which can show more image vertically than its standard theatrical frame.',
        });
    }

    if (presentation.imax3d) {
        addIfUnique(recommendations, {
            format: 'IMAX',
            label: 'IMAX 3D',
            summary: 'Verified IMAX 3D presentation',
            details: ['Choose a screening explicitly advertised as IMAX 3D'],
            why: 'The movie has a verified IMAX 3D release. A standard IMAX or 2D listing does not guarantee this presentation.',
        });
    }

    const announcedFormats = presentation.announcedFormats || [];
    announcedFormats.forEach((format) => {
        if (['IMAX_70MM', 'IMAX_GT_LASER', 'DOLBY_CINEMA', '70MM', 'IMAX_LASER'].includes(format)) return;
        addIfUnique(recommendations, {
            format,
            label: FORMAT_LABELS[format],
            summary: `Verified ${FORMAT_LABELS[format]} release`,
            details: [`Choose a screening explicitly advertised as ${FORMAT_LABELS[format]}`],
            why: `${FORMAT_LABELS[format]} has been verified as an announced presentation for this movie. Auditorium capabilities still need to match the advertised screening.`,
        });
    });

    const tiers: FormatRecommendation['tier'][] = [
        'Best Experience',
        'Excellent Alternative',
        'Great Alternative',
        'Good Alternative',
    ];

    return recommendations.map((recommendation, index) => ({
        ...recommendation,
        tier: tiers[Math.min(index, tiers.length - 1)],
    }));
}

export function getScreeningCompatibilityReason(
    presentation: MoviePresentation,
    format: CinemaFormat,
): string | undefined {
    if (format === 'IMAX_70MM' && presentation.imax70mmRelease) {
        return presentation.imaxExpandedRatio === '1.43:1'
            ? "Supports the movie's verified 15/70 and 1.43:1 presentation."
            : "Advertised in the movie's verified IMAX 70mm format.";
    }
    if (format === 'IMAX_GT_LASER' && presentation.imaxExpandedRatio === '1.43:1') {
        return "Supports the movie's full-height 1.43:1 digital IMAX presentation.";
    }
    if (format === 'DOLBY_CINEMA' && (presentation.dolbyCinemaRelease || presentation.dolbyVisionTheatrical)) {
        return 'Matches the movie’s verified Dolby theatrical presentation.';
    }
    if (format === 'IMAX_LASER' && presentation.imaxExpandedRatio === '1.90:1') {
        return 'Supports the movie’s expanded 1.90:1 IMAX presentation.';
    }
    if (format === '70MM' && presentation.standard70mmRelease) {
        return 'Advertised as an actual 70mm film screening for this verified release.';
    }
    return undefined;
}
