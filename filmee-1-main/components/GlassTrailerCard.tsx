import React from 'react';
import { Play, Calendar, Star } from 'lucide-react';
import { motion } from 'framer-motion';
import { Trailer } from '../types';

interface GlassTrailerCardProps {
    trailer: Trailer;
    onClick: () => void;
    isSelected?: boolean;
}

export const GlassTrailerCard: React.FC<GlassTrailerCardProps> = ({ trailer, onClick, isSelected }) => {
    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="group relative cursor-pointer"
            onClick={onClick}
        >
            {/* Outer glow */}
            <div className={`absolute -inset-0.5 bg-gradient-to-br from-purple-500/20 via-transparent to-cyan-500/20 rounded-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 blur-xl ${isSelected ? 'opacity-100' : ''}`} />

            {/* Glass card */}
            <div className={`relative bg-card backdrop-blur-2xl rounded-3xl border overflow-hidden shadow-2xl transition-all duration-300 ${isSelected ? 'border-yellow-400/50 bg-muted' : 'border-border hover:border-muted-foreground/20'}`}>
                {/* Thumbnail */}
                <div className="relative aspect-video overflow-hidden">
                    <img
                        src={`https://img.youtube.com/vi/${trailer.key}/maxresdefault.jpg`}
                        alt={trailer.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                    />

                    {/* Gradient overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

                    {/* Play button */}
                    <motion.div
                        className="absolute inset-0 flex items-center justify-center"
                        whileHover={{ scale: 1.1 }}
                    >
                        <div className="relative">
                            <div className="absolute -inset-4 bg-purple-500/30 rounded-full blur-2xl" />
                            <button className="relative w-16 h-16 rounded-full bg-white/20 backdrop-blur-xl border border-white/30 flex items-center justify-center group-hover:bg-white/30 transition-all duration-300">
                                <Play className="w-7 h-7 text-white fill-white ml-1" />
                            </button>
                        </div>
                    </motion.div>

                    {/* Rating badge */}
                    <div className="absolute top-3 right-3">
                        <div className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-xl border border-white/20 text-xs text-white">
                            <Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />
                            {trailer.vote_average.toFixed(1)}
                        </div>
                    </div>
                </div>

                {/* Content */}
                <div className="p-5">
                    <h3 className="text-foreground text-lg font-bold mb-2 group-hover:text-transparent group-hover:bg-gradient-to-r group-hover:from-purple-400 group-hover:to-cyan-400 group-hover:bg-clip-text transition-all duration-300 line-clamp-1">
                        {trailer.title}
                    </h3>

                    <p className="text-muted-foreground text-sm mb-3 line-clamp-2">
                        {trailer.overview}
                    </p>

                    {/* Metadata */}
                    <div className="flex items-center gap-3 text-xs text-muted-foreground/70">
                        <div className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {trailer.release_date}
                        </div>
                        <span>•</span>
                        <span>{trailer.trailerTitle}</span>
                    </div>
                </div>
            </div>
        </motion.div>
    );
}
