import React from 'react';
import { ExternalLink } from 'lucide-react';
import { motion } from 'framer-motion';
import { NewsArticle } from '../types';

interface GlassNewsCardProps {
    article: NewsArticle;
    onClick: () => void;
}

export const GlassNewsCard: React.FC<GlassNewsCardProps> = ({ article, onClick }) => {
    return (
        <motion.article
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="group relative cursor-pointer"
            onClick={onClick}
        >
            {/* Outer glow */}
            <div className="absolute -inset-0.5 bg-gradient-to-br from-purple-500/20 via-transparent to-cyan-500/20 rounded-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 blur-xl" />

            {/* Glass card */}
            <div className="relative bg-card backdrop-blur-2xl rounded-3xl border border-border overflow-hidden shadow-2xl hover:border-muted-foreground/20 transition-all duration-300">
                {/* Featured image */}
                <div className="relative aspect-[16/9] overflow-hidden">
                    <img
                        src={article.imageUrl}
                        alt={article.title}
                        className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                    />

                    {/* Gradient overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                    {/* Source badge */}
                    <div className="absolute top-4 left-4">
                        <div className="px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-xl border border-white/20 text-xs text-white">
                            {article.sourceName}
                        </div>
                    </div>
                </div>

                {/* Content */}
                <div className="p-6">
                    <h3 className="text-foreground text-lg font-bold mb-3 group-hover:text-transparent group-hover:bg-gradient-to-r group-hover:from-purple-400 group-hover:to-cyan-400 group-hover:bg-clip-text transition-all duration-300 line-clamp-2">
                        {article.title}
                    </h3>

                    <p className="text-muted-foreground text-sm mb-4 line-clamp-2 leading-relaxed">
                        {article.summary}
                    </p>

                    {/* Metadata */}
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3 text-xs text-muted-foreground/60">
                            <span>{article.publishedAt}</span>
                            <span>•</span>
                            <span>{article.readTime || '3 min read'}</span>
                        </div>

                        <motion.button
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.9 }}
                            onClick={(e) => {
                                e.stopPropagation();
                                window.open(article.sourceUrl, '_blank', 'noopener,noreferrer');
                            }}
                            className="p-2 rounded-lg bg-muted/50 backdrop-blur-xl border border-border hover:bg-muted transition-colors"
                        >
                            <ExternalLink className="w-4 h-4 text-muted-foreground" />
                        </motion.button>
                    </div>
                </div>
            </div>
        </motion.article>
    );
}
