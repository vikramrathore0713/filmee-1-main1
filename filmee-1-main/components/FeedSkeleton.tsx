import React from 'react';

export function FeedSkeleton() {
    return (
        <div role="status" aria-label="Loading activity">
            {[0, 1, 2].map((index) => (
                <div key={index} className="home-film-chapter home-feed-skeleton motion-safe:animate-pulse" aria-hidden="true">
                    <div className="home-skeleton-art">
                        <div className="home-skeleton-poster" />
                        <div className="home-skeleton-title space-y-2.5">
                            <div className="h-6 w-4/5 bg-white/[0.08]" />
                            <div className="h-3 w-2/5 bg-white/[0.06]" />
                        </div>
                    </div>
                    <div className="home-chapter-body">
                        <div className="home-chapter-identity">
                            <div className="h-[2.35rem] w-[2.35rem] shrink-0 rounded-full bg-white/[0.08]" />
                            <div className="flex-1 space-y-2">
                                <div className="h-3.5 w-36 bg-white/[0.08]" />
                                <div className="h-2.5 w-24 bg-white/[0.055]" />
                            </div>
                        </div>
                        <div className="mt-5 space-y-3">
                            <div className="h-3.5 w-full bg-white/[0.075]" />
                            <div className="h-3.5 w-11/12 bg-white/[0.075]" />
                            <div className="h-3.5 w-3/5 bg-white/[0.055]" />
                        </div>
                        <div className="home-chapter-actions">
                            {[0, 1, 2, 3].map(action => <div key={action} className="mx-auto h-3.5 w-10 bg-white/[0.06]" />)}
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
}
