import React from 'react';

export function FeedSkeleton() {
    return (
        <div role="status" aria-label="Loading activity">
            {[0, 1, 2].map((index) => (
                <div key={index} className="feed-skeleton motion-safe:animate-pulse" aria-hidden="true">
                    <div className="feed-post-inner">
                        <div className="feed-post-header feed-identity-rail flex items-center">
                            <div className="feed-skeleton-block feed-skeleton-avatar" />
                            <div className="flex-1 space-y-2">
                                <div className="feed-skeleton-block h-5 w-36" />
                                <div className="feed-skeleton-block h-3.5 w-44 max-w-full" />
                            </div>
                        </div>
                        <div className="feed-post-body">
                            <div className="feed-movie-context flex items-center gap-3">
                                <div className="feed-skeleton-block feed-poster shrink-0" />
                                <div className="min-w-0 flex-1 space-y-3">
                                    <div className="feed-skeleton-block h-6 w-4/5" />
                                    <div className="feed-skeleton-block h-8 w-32 max-w-full" />
                                </div>
                            </div>
                            <div className="space-y-3">
                                <div className="feed-skeleton-block h-4 w-full" />
                                <div className="feed-skeleton-block h-4 w-full" />
                                <div className="feed-skeleton-block h-4 w-3/4" />
                            </div>
                        </div>
                        <div className="feed-actions h-11 items-center">
                            {[0, 1, 2, 3].map(action => <div key={action} className="feed-skeleton-block mx-2 h-5 w-8" />)}
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
}
