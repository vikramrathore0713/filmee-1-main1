import React, { useId } from 'react';
import { ChevronRight, UserRound } from 'lucide-react';

export interface MovieCastRailItem {
    id: string | number;
    name: string;
    character?: string | null;
    imageUrl?: string | null;
}

export interface MovieCastRailProps {
    cast: readonly MovieCastRailItem[];
    onSelectCastMember?: (member: MovieCastRailItem) => void;
    onViewAll?: () => void;
    maxItems?: number;
    title?: string;
}

interface CastCardProps {
    member: MovieCastRailItem;
    onSelect?: (member: MovieCastRailItem) => void;
}

function CastCard({ member, onSelect }: CastCardProps) {
    const content = (
        <>
            <div className="aspect-[4/5] w-full overflow-hidden rounded-xl bg-muted">
                {member.imageUrl ? (
                    <img
                        src={member.imageUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.025]"
                    />
                ) : (
                    <span className="flex h-full w-full items-center justify-center text-muted-foreground" aria-hidden="true">
                        <UserRound className="h-8 w-8" strokeWidth={1.5} />
                    </span>
                )}
            </div>
            <span className="mt-2 block truncate text-[13px] font-bold leading-tight text-foreground">
                {member.name}
            </span>
            {member.character ? (
                <span className="mt-0.5 block truncate text-[11px] leading-tight text-muted-foreground">
                    {member.character}
                </span>
            ) : null}
        </>
    );

    const className = "group w-[108px] shrink-0 snap-start text-left outline-none";

    if (!onSelect) {
        return <article className={className}>{content}</article>;
    }

    return (
        <button
            type="button"
            className={`${className} rounded-xl focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background`}
            onClick={() => onSelect(member)}
            aria-label={`View ${member.name}${member.character ? ` as ${member.character}` : ''}`}
        >
            {content}
        </button>
    );
}

export function MovieCastRail({
    cast,
    onSelectCastMember,
    onViewAll,
    maxItems = 8,
    title = 'Top cast',
}: MovieCastRailProps) {
    const headingId = useId();
    const visibleCast = cast.slice(0, Math.min(8, Math.max(0, maxItems)));

    if (visibleCast.length === 0) return null;

    return (
        <section aria-labelledby={headingId}>
            <div className="mb-3 flex min-h-11 items-center justify-between gap-3">
                <h2 id={headingId} className="text-lg font-bold tracking-[-0.02em] text-foreground sm:text-xl">
                    {title}
                </h2>
                {onViewAll ? (
                    <button
                        type="button"
                        onClick={onViewAll}
                        className="pressable -mr-2 inline-flex min-h-11 items-center gap-0.5 rounded-lg px-2 text-xs font-bold text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
                        aria-label="View all cast members"
                    >
                        View all
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                ) : null}
            </div>

            <div
                className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0"
                aria-label={`${title} carousel`}
            >
                {visibleCast.map((member) => (
                    <CastCard key={member.id} member={member} onSelect={onSelectCastMember} />
                ))}
            </div>
        </section>
    );
}

export default MovieCastRail;
