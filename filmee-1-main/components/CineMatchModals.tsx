import React from 'react';
import { X, Lock, Film, Clapperboard, Users, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { CineMatchResult } from '../utils/cineMatch';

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
        showLockIcon,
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
            case 'MOVIE BUFFS': return 'text-red-400 border-red-500/30 bg-red-500/10';
            case 'MOVIE BUDDIES': return 'text-yellow-400 border-yellow-500/30 bg-yellow-500/10';
            case 'CINE PAIR': return 'text-cyan-400 border-cyan-500/30 bg-cyan-500/10';
            case 'PERFECT MATCH': return 'text-purple-400 border-purple-500/30 bg-purple-500/10';
            default: return 'text-gray-400 border-gray-500/30 bg-gray-500/10';
        }
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    {/* Backdrop */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={onClose}
                        className="absolute inset-0 bg-black/60 backdrop-blur-md"
                    />

                    {/* Modal */}
                    <motion.div
                        initial={{ scale: 0.9, opacity: 0, y: 20 }}
                        animate={{ scale: 1, opacity: 1, y: 0 }}
                        exit={{ scale: 0.9, opacity: 0, y: 20 }}
                        className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-[#0f172a] border border-white/10 rounded-3xl shadow-2xl scrollbar-hide"
                    >
                        {/* Close Button */}
                        <button
                            onClick={onClose}
                            className="absolute top-4 right-4 p-2 rounded-full bg-white/5 hover:bg-white/10 transition-colors z-10"
                        >
                            <X className="w-5 h-5 text-gray-400" />
                        </button>

                        {!cineMatchUnlocked ? (
                            // LOCKED STATE UI
                            <div className="p-8 md:p-12 text-center space-y-8">
                                <div className="mx-auto w-20 h-20 rounded-full bg-white/5 flex items-center justify-center border border-white/10 mb-6">
                                    <Lock className="w-10 h-10 text-gray-400" />
                                </div>
                                <h2 className="text-3xl font-bold bg-gradient-to-r from-gray-200 to-gray-400 bg-clip-text text-transparent">
                                    Cine Match Locked
                                </h2>
                                <p className="text-gray-400 max-w-md mx-auto text-lg">
                                    {message}
                                </p>

                                <div className="space-y-6 max-w-md mx-auto bg-white/5 p-6 rounded-2xl border border-white/5">
                                    <div className="space-y-2">
                                        <div className="flex justify-between text-sm font-medium text-gray-300">
                                            <span>You</span>
                                            <span>{userAProgress}/15</span>
                                        </div>
                                        <div className="h-3 bg-white/5 rounded-full overflow-hidden">
                                            <motion.div
                                                initial={{ width: 0 }}
                                                animate={{ width: `${userAProgressBar}%` }}
                                                className="h-full bg-gradient-to-r from-purple-500 to-indigo-500"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <div className="flex justify-between text-sm font-medium text-gray-300">
                                            <span>{userBName}</span>
                                            <span>{userBProgress}/15</span>
                                        </div>
                                        <div className="h-3 bg-white/5 rounded-full overflow-hidden">
                                            <motion.div
                                                initial={{ width: 0 }}
                                                animate={{ width: `${userBProgressBar}%` }}
                                                className="h-full bg-gradient-to-r from-cyan-500 to-blue-500"
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="pt-4 text-sm font-medium text-cyan-400">
                                    {lockedCTA}
                                </div>
                            </div>
                        ) : (
                            // UNLOCKED STATE (INSIGHTS) UI
                            <div className="p-0">
                                {/* Score Header */}
                                <div className="bg-gradient-to-b from-purple-900/20 to-transparent p-8 md:p-12 text-center border-b border-white/5">
                                    <div className="inline-flex items-center justify-center w-32 h-32 rounded-full border-4 border-purple-500/30 bg-purple-500/10 mb-6 relative">
                                        <div className="absolute inset-0 rounded-full border-t-4 border-purple-500 animate-[spin_3s_linear_infinite]" />
                                        <span className="text-5xl font-black text-white">{score}%</span>
                                    </div>
                                    <h2 className="text-2xl font-bold text-white mb-2">Taste Match</h2>
                                    <div className={`inline-block px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border ${getBadgeColor()}`}>
                                        {scoreBadge} Match
                                    </div>
                                </div>

                                <div className="p-6 md:p-8 space-y-10">

                                    {/* commonMoviesGrid */}
                                    {commonMovies.length > 0 && (
                                        <section>
                                            <div className="flex items-center gap-2 mb-4">
                                                <Film className="w-5 h-5 text-purple-400" />
                                                <h3 className="text-xl font-bold text-white">Common Favorites</h3>
                                            </div>
                                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                                                {commonMovies.map((item) => (
                                                    <div key={item.id} className="group cursor-pointer">
                                                        <div className="aspect-[2/3] rounded-xl overflow-hidden bg-gray-800 mb-2 border border-white/5 group-hover:border-purple-500/50 transition-colors relative">
                                                            <img src={item.poster_path} alt={item.item?.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                                                            <div className="absolute top-1 right-1 bg-black/60 px-1.5 py-0.5 rounded text-[10px] text-white/80">
                                                                {item.relevance.toFixed(2)} rel
                                                            </div>
                                                        </div>
                                                        <p className="text-sm font-medium text-gray-300 truncate group-hover:text-white transition-colors">{item.item?.title}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        </section>
                                    )}

                                    <div className="space-y-8">
                                        {/* commonGenresRow */}
                                        <section className="bg-white/5 p-6 rounded-2xl border border-white/5">
                                            <div className="flex items-center gap-2 mb-4">
                                                <Clapperboard className="w-5 h-5 text-cyan-400" />
                                                <h3 className="text-lg font-bold text-white">Shared Genres</h3>
                                            </div>
                                            {commonGenres.length > 0 ? (
                                                <div className="flex flex-wrap gap-2">
                                                    {commonGenres.map(g => (
                                                        <span key={g.id} className="px-3 py-1.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 text-sm font-medium flex items-center gap-2">
                                                            {g.name}
                                                            <span className="text-[10px] opacity-60">({g.relevance.toFixed(2)})</span>
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : (
                                                <p className="text-gray-500">No strong genre overlap found.</p>
                                            )}
                                        </section>

                                        {/* commonActorsRow */}
                                        <section className="bg-white/5 p-6 rounded-2xl border border-white/5">
                                            <div className="flex items-center gap-2 mb-4">
                                                <Users className="w-5 h-5 text-emerald-400" />
                                                <h3 className="text-lg font-bold text-white">Shared Stars</h3>
                                            </div>
                                            {commonActors.length > 0 ? (
                                                <div className="flex flex-wrap gap-2">
                                                    {commonActors.map(a => (
                                                        <span key={a.id} className="px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 text-sm font-medium flex items-center gap-2">
                                                            {a.name}
                                                            <span className="text-[10px] opacity-60">({a.relevance.toFixed(2)})</span>
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : (
                                                <p className="text-gray-500">No common actors found.</p>
                                            )}
                                        </section>
                                    </div>

                                    {/* recommendationsSplit */}
                                    {(uniqueRecommendationsA.length > 0 || uniqueRecommendationsB.length > 0) && (
                                        <div className="grid md:grid-cols-2 gap-8 pt-4 border-t border-white/5">
                                            {/* Left Column: Recommendations for A (from B) */}
                                            <section>
                                                <div className="flex items-center gap-2 mb-4">
                                                    <Sparkles className="w-5 h-5 text-yellow-400" />
                                                    <h3 className="text-lg font-bold text-white">For {userAName}</h3>
                                                    <span className="text-xs text-gray-500 uppercase tracking-widest ml-auto">From {userBName}</span>
                                                </div>
                                                <div className="space-y-3">
                                                    {uniqueRecommendationsA.map(m => (
                                                        <div key={m.id} className="flex gap-3 bg-white/5 hover:bg-white/10 p-2 rounded-xl border border-white/5 hover:border-yellow-500/20 transition-all cursor-pointer group">
                                                            <img src={m.poster} alt={m.title} className="w-12 h-18 rounded-lg object-cover bg-gray-800" />
                                                            <div className="flex-1 min-w-0 flex flex-col justify-center">
                                                                <h4 className="text-sm font-bold text-gray-200 group-hover:text-yellow-400 truncate">{m.title}</h4>
                                                                <div className="flex flex-wrap gap-1 mt-1">
                                                                    {m.matchedGenres.slice(0, 2).map(g => (
                                                                        <span key={g} className="text-[10px] px-1.5 py-0.5 rounded bg-black/40 text-gray-400">{g}</span>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <div className="flex flex-col items-end justify-center">
                                                                <span className="text-xs font-mono text-yellow-500/70">{m.recommendationScore.toFixed(2)}</span>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </section>

                                            {/* Right Column: Recommendations for B (from A) */}
                                            <section>
                                                <div className="flex items-center gap-2 mb-4">
                                                    <Sparkles className="w-5 h-5 text-pink-400" />
                                                    <h3 className="text-lg font-bold text-white">For {userBName}</h3>
                                                    <span className="text-xs text-gray-500 uppercase tracking-widest ml-auto">From {userAName}</span>
                                                </div>
                                                <div className="space-y-3">
                                                    {uniqueRecommendationsB.map(m => (
                                                        <div key={m.id} className="flex gap-3 bg-white/5 hover:bg-white/10 p-2 rounded-xl border border-white/5 hover:border-pink-500/20 transition-all cursor-pointer group">
                                                            <img src={m.poster} alt={m.title} className="w-12 h-18 rounded-lg object-cover bg-gray-800" />
                                                            <div className="flex-1 min-w-0 flex flex-col justify-center">
                                                                <h4 className="text-sm font-bold text-gray-200 group-hover:text-pink-400 truncate">{m.title}</h4>
                                                                <div className="flex flex-wrap gap-1 mt-1">
                                                                    {m.matchedGenres.slice(0, 2).map(g => (
                                                                        <span key={g} className="text-[10px] px-1.5 py-0.5 rounded bg-black/40 text-gray-400">{g}</span>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <div className="flex flex-col items-end justify-center">
                                                                <span className="text-xs font-mono text-pink-500/70">{m.recommendationScore.toFixed(2)}</span>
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
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );
}
