import React from 'react';
import { Lock, Film, Clapperboard, Users, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import { CineMatchResult } from '../utils/cineMatch';
import { Modal, ModalContent } from './ui';

interface CineMatchModalsProps {
    isOpen: boolean;
    onClose: () => void;
    data: CineMatchResult | null;
    userAName: string;
    userBName: string;
}

export function CineMatchModals({ isOpen, onClose, data, userAName, userBName }: CineMatchModalsProps) {
    if (!data) return null;

    const {
        cineMatchUnlocked,
        // Locked
        userAProgress = 0,
        userBProgress = 0,
        userAProgressBar = 0,
        userBProgressBar = 0,
        message,
        lockedCTA,
        // Unlocked
        score,
        scoreBadge,
        commonMovies = [],
        commonGenres = [],
        commonActors = [],
        uniqueRecommendationsA = [],
        uniqueRecommendationsB = []
    } = data;

    // Helper to get badge color
    const getBadgeColor = () => {
        switch (scoreBadge) {
            case 'MOVIE BUFFS': return 'text-red-700 dark:text-red-400 border-red-500/30 bg-red-500/10';
            case 'MOVIE BUDDIES': return 'text-yellow-700 dark:text-yellow-400 border-yellow-500/30 bg-yellow-500/10';
            case 'CINE PAIR': return 'text-cyan-700 dark:text-cyan-400 border-cyan-500/30 bg-cyan-500/10';
            case 'PERFECT MATCH': return 'text-primary border-purple-500/30 bg-purple-500/10';
            default: return 'text-muted-foreground border-gray-500/30 bg-gray-500/10';
        }
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            ariaLabel={cineMatchUnlocked ? `Cine Match between ${userAName} and ${userBName}` : 'Cine Match locked'}
            className="max-w-4xl"
        >
            <ModalContent
                onClose={onClose}
                className="w-full rounded-3xl border-border bg-card p-0 shadow-2xl"
            >
                <div className="min-h-0 flex-1 overflow-y-auto scrollbar-hide">

                        {!cineMatchUnlocked ? (
                            // LOCKED STATE UI
                            <div className="p-8 md:p-12 text-center space-y-8">
                                <div className="mx-auto w-20 h-20 rounded-full bg-muted/50 flex items-center justify-center border border-border mb-6">
                                    <Lock className="w-10 h-10 text-muted-foreground" aria-hidden="true" />
                                </div>
                                <h2 className="text-3xl font-bold bg-gradient-to-r from-foreground to-muted-foreground bg-clip-text text-transparent">
                                    Cine Match Locked
                                </h2>
                                <p className="text-muted-foreground max-w-md mx-auto text-lg">
                                    {message}
                                </p>

                                <div className="space-y-6 max-w-md mx-auto bg-muted/50 p-6 rounded-2xl border border-border/60">
                                    <div className="space-y-2">
                                        <div className="flex justify-between text-sm font-medium text-foreground/80">
                                            <span>You</span>
                                            <span>{userAProgress}/15</span>
                                        </div>
                                        <div
                                            className="h-3 bg-muted/50 rounded-full overflow-hidden"
                                            role="progressbar"
                                            aria-label="Your Cine Match progress"
                                            aria-valuemin={0}
                                            aria-valuemax={15}
                                            aria-valuenow={userAProgress}
                                            aria-valuetext={`${userAProgress} of 15 ratings complete`}
                                        >
                                            <motion.div
                                                initial={{ width: 0 }}
                                                animate={{ width: `${userAProgressBar}%` }}
                                                className="h-full bg-gradient-to-r from-purple-500 to-indigo-500"
                                                aria-hidden="true"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <div className="flex justify-between text-sm font-medium text-foreground/80">
                                            <span>{userBName}</span>
                                            <span>{userBProgress}/15</span>
                                        </div>
                                        <div
                                            className="h-3 bg-muted/50 rounded-full overflow-hidden"
                                            role="progressbar"
                                            aria-label={`${userBName}'s Cine Match progress`}
                                            aria-valuemin={0}
                                            aria-valuemax={15}
                                            aria-valuenow={userBProgress}
                                            aria-valuetext={`${userBProgress} of 15 ratings complete`}
                                        >
                                            <motion.div
                                                initial={{ width: 0 }}
                                                animate={{ width: `${userBProgressBar}%` }}
                                                className="h-full bg-gradient-to-r from-cyan-500 to-blue-500"
                                                aria-hidden="true"
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="pt-4 text-sm font-medium text-cyan-700 dark:text-cyan-400">
                                    {lockedCTA}
                                </div>
                            </div>
                        ) : (
                            // UNLOCKED STATE (INSIGHTS) UI
                            <div className="p-0">
                                {/* Score Header */}
                                <div className="bg-gradient-to-b from-purple-900/20 to-transparent p-8 md:p-12 text-center border-b border-border/60">
                                    <div
                                        className="inline-flex items-center justify-center w-32 h-32 rounded-full border-4 border-purple-500/30 bg-purple-500/10 mb-6 relative"
                                        aria-label={`${score} percent taste match`}
                                    >
                                        <div className="absolute inset-0 rounded-full border-t-4 border-purple-500 animate-[spin_3s_linear_infinite]" aria-hidden="true" />
                                        <span className="text-5xl font-black text-foreground" aria-hidden="true">{score}%</span>
                                    </div>
                                    <h2 className="text-2xl font-bold text-foreground mb-2">Taste Match</h2>
                                    <div className={`inline-block px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border ${getBadgeColor()}`}>
                                        {scoreBadge} Match
                                    </div>
                                </div>

                                <div className="p-6 md:p-8 space-y-10">

                                    {/* commonMoviesGrid */}
                                    {commonMovies.length > 0 && (
                                        <section>
                                            <div className="flex items-center gap-2 mb-4">
                                                <Film className="w-5 h-5 text-primary" aria-hidden="true" />
                                                <h3 className="text-xl font-bold text-foreground">Common Favorites</h3>
                                            </div>
                                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                                                {commonMovies.map((item) => (
                                                    <div key={item.id}>
                                                        <div className="aspect-[2/3] rounded-xl overflow-hidden bg-muted mb-2 border border-border/60 relative">
                                                            <img src={item.poster_path} alt={`${item.item?.title || 'Movie'} poster`} className="w-full h-full object-cover" />
                                                            <div className="absolute top-1 right-1 bg-black/60 px-1.5 py-0.5 rounded text-[10px] text-white/80">
                                                                {item.relevance.toFixed(2)} rel
                                                            </div>
                                                        </div>
                                                        <p className="text-sm font-medium text-foreground/80 truncate">{item.item?.title}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        </section>
                                    )}

                                    <div className="space-y-8">
                                        {/* commonGenresRow */}
                                        <section className="bg-muted/50 p-6 rounded-2xl border border-border/60">
                                            <div className="flex items-center gap-2 mb-4">
                                                <Clapperboard className="w-5 h-5 text-cyan-700 dark:text-cyan-400" aria-hidden="true" />
                                                <h3 className="text-lg font-bold text-foreground">Shared Genres</h3>
                                            </div>
                                            {commonGenres.length > 0 ? (
                                                <div className="flex flex-wrap gap-2">
                                                    {commonGenres.map(g => (
                                                        <span key={g.id} className="px-3 py-1.5 rounded-full bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/20 text-sm font-medium flex items-center gap-2">
                                                            {g.name}
                                                            <span className="text-[10px] opacity-60">({g.relevance.toFixed(2)})</span>
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : (
                                                <p className="text-muted-foreground">No strong genre overlap found.</p>
                                            )}
                                        </section>

                                        {/* commonActorsRow */}
                                        <section className="bg-muted/50 p-6 rounded-2xl border border-border/60">
                                            <div className="flex items-center gap-2 mb-4">
                                                <Users className="w-5 h-5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                                                <h3 className="text-lg font-bold text-foreground">Shared Stars</h3>
                                            </div>
                                            {commonActors.length > 0 ? (
                                                <div className="flex flex-wrap gap-2">
                                                    {commonActors.map(a => (
                                                        <span key={a.id} className="px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-sm font-medium flex items-center gap-2">
                                                            {a.name}
                                                            <span className="text-[10px] opacity-60">({a.relevance.toFixed(2)})</span>
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : (
                                                <p className="text-muted-foreground">No common actors found.</p>
                                            )}
                                        </section>
                                    </div>

                                    {/* recommendationsSplit */}
                                    {(uniqueRecommendationsA.length > 0 || uniqueRecommendationsB.length > 0) && (
                                        <div className="grid md:grid-cols-2 gap-8 pt-4 border-t border-border/60">
                                            {/* Left Column: Recommendations for A (from B) */}
                                            <section>
                                                <div className="flex items-center gap-2 mb-4">
                                                    <Sparkles className="w-5 h-5 text-yellow-700 dark:text-yellow-400" aria-hidden="true" />
                                                    <h3 className="text-lg font-bold text-foreground">For {userAName}</h3>
                                                    <span className="text-xs text-muted-foreground uppercase tracking-widest ml-auto">From {userBName}</span>
                                                </div>
                                                <div className="space-y-3">
                                                    {uniqueRecommendationsA.map(m => (
                                                        <div key={m.id} className="flex gap-3 bg-muted/50 p-2 rounded-xl border border-border/60">
                                                            <img src={m.poster} alt={`${m.title} poster`} className="w-12 h-18 rounded-lg object-cover bg-muted" />
                                                            <div className="flex-1 min-w-0 flex flex-col justify-center">
                                                                <h4 className="text-sm font-bold text-foreground truncate">{m.title}</h4>
                                                                <div className="flex flex-wrap gap-1 mt-1">
                                                                    {m.matchedGenres.slice(0, 2).map(g => (
                                                                        <span key={g} className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{g}</span>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <div className="flex flex-col items-end justify-center">
                                                                <span className="text-xs font-mono text-yellow-700 dark:text-yellow-500/70">{m.recommendationScore.toFixed(2)}</span>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </section>

                                            {/* Right Column: Recommendations for B (from A) */}
                                            <section>
                                                <div className="flex items-center gap-2 mb-4">
                                                    <Sparkles className="w-5 h-5 text-pink-700 dark:text-pink-400" aria-hidden="true" />
                                                    <h3 className="text-lg font-bold text-foreground">For {userBName}</h3>
                                                    <span className="text-xs text-muted-foreground uppercase tracking-widest ml-auto">From {userAName}</span>
                                                </div>
                                                <div className="space-y-3">
                                                    {uniqueRecommendationsB.map(m => (
                                                        <div key={m.id} className="flex gap-3 bg-muted/50 p-2 rounded-xl border border-border/60">
                                                            <img src={m.poster} alt={`${m.title} poster`} className="w-12 h-18 rounded-lg object-cover bg-muted" />
                                                            <div className="flex-1 min-w-0 flex flex-col justify-center">
                                                                <h4 className="text-sm font-bold text-foreground truncate">{m.title}</h4>
                                                                <div className="flex flex-wrap gap-1 mt-1">
                                                                    {m.matchedGenres.slice(0, 2).map(g => (
                                                                        <span key={g} className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{g}</span>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <div className="flex flex-col items-end justify-center">
                                                                <span className="text-xs font-mono text-pink-700 dark:text-pink-500/70">{m.recommendationScore.toFixed(2)}</span>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </section>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                </div>
            </ModalContent>
        </Modal>
    );
}
