import React from 'react';
import { ExternalLink } from 'lucide-react';
import type { WeeklyExperienceMovie } from '../types/experience';

function DetailRow({ label, value }: { label: string; value?: string }) {
    if (!value) return null;
    return (
        <div className="grid grid-cols-[minmax(6.25rem,0.8fr)_minmax(0,1.2fr)] gap-4 border-b border-[color:var(--cinema-rule,rgba(255,255,255,0.06))] py-3 last:border-b-0">
            <dt className="text-xs text-[color:var(--cinema-meta,#85818d)]">{label}</dt>
            <dd className="min-w-0 text-right text-xs font-semibold leading-5 text-[color:var(--cinema-ink,#e7e1da)]">{value}</dd>
        </div>
    );
}

/** Shared by the weekly guide sheet and a movie's Experience page. */
export function WeeklyPresentationDetails({ movie }: { movie: WeeklyExperienceMovie }) {
    const { presentationData, recommendation } = movie;
    return (
        <>
            <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.16em] text-[color:var(--cinema-meta,#85818d)]">Best format to book</p>
            <p className="mt-1 text-xl font-extrabold text-[color:var(--cinema-accent,#b8a2e3)]">{recommendation.label}</p>
            <p className="mt-2 max-w-md text-sm leading-6 text-[color:var(--cinema-secondary,#aaa5af)]">{recommendation.instruction}</p>

            <div className="my-6 h-px bg-border" />
            <h3 className="text-[10px] font-bold uppercase tracking-[0.16em] text-[color:var(--cinema-meta,#85818d)]">Theatrical presentation</h3>
            <dl className="mt-2">
                <DetailRow label="Resolution" value={presentationData.resolution} />
                <DetailRow label="Aspect ratio" value={presentationData.aspectRatio} />
                <DetailRow label="Audio" value={presentationData.audioFormats.join(' / ')} />
                <DetailRow label="Language" value={presentationData.language} />
                <DetailRow label="Subtitles" value={presentationData.subtitles} />
                <DetailRow label="Runtime" value={presentationData.runtime} />
                <DetailRow label="IMAX" value={presentationData.imaxPresentation} />
                <DetailRow label="Film presentation" value={presentationData.filmPresentation} />
                <DetailRow label="Other verified formats" value={presentationData.otherVerifiedFormats?.join(' / ')} />
            </dl>
            <p className="mt-5 text-[10px] leading-4 text-[color:var(--cinema-meta,#696570)]">
                Verified {presentationData.source.verifiedAt} ·{' '}
                {presentationData.source.sourceUrl ? (
                    <a href={presentationData.source.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-[color:var(--cinema-secondary,#aaa5af)]">
                        {presentationData.source.name}<ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                ) : presentationData.source.name}
            </p>
        </>
    );
}
