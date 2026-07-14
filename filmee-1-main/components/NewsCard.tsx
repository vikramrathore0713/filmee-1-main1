import React from "react";
import { NewsArticle } from "../types";
import { Clock, ExternalLink } from "lucide-react";
import { useTheme } from "./ThemeContext";

interface NewsCardProps {
  article: NewsArticle;
  onClick?: () => void;
}

export const NewsCard: React.FC<NewsCardProps> = ({ article, onClick }) => {
  const { theme } = useTheme();
  return (
    <div
      className={`backdrop-blur-sm rounded-2xl border shadow-sm hover:shadow-md transition-shadow overflow-hidden mb-6 group cursor-pointer ${theme === 'light' ? 'bg-white border-slate-200' : 'bg-[#1e293b]/40 border-slate-800'}`}
      onClick={onClick}
    >
      <div className="block relative overflow-hidden">
        <img
          src={article.imageUrl}
          alt={article.title}
          className="w-full h-auto object-contain transition-transform duration-500 group-hover:scale-105"
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1485846234645-a62644f84728?q=80&w=2059&auto=format&fit=crop";
          }}
        />
        <div className="absolute top-4 left-4">
          <span className="px-3 py-1 bg-slate-900/90 backdrop-blur-sm text-white text-xs font-bold rounded-full shadow-sm">
            {article.sourceName}
          </span>
        </div>
      </div>

      <div className="p-5">
        <div className="block group-hover:text-blue-400 transition-colors">
          <h3 className={`text-xl font-bold leading-tight mb-3 ${theme === 'light' ? 'text-slate-900' : 'text-slate-100'}`}>
            {article.title}
          </h3>
        </div>

        <p className={`text-sm leading-relaxed mb-4 line-clamp-3 ${theme === 'light' ? 'text-slate-600' : 'text-slate-100'}`}>
          {article.summary}
        </p>

        <div className={`flex items-center justify-between text-xs pt-4 border-t ${theme === 'light' ? 'text-slate-500 border-slate-200' : 'text-slate-400 border-slate-800'}`}>
          <div className="flex items-center gap-3">
            <span>{article.publishedAt}</span>
            <span>•</span>
            <span>{article.readTime || "2 min read"}</span>
            <span>•</span>
            <span className={`font-medium ${theme === 'light' ? 'text-slate-600' : 'text-slate-400'}`}>{article.sourceName}</span>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              window.open(article.sourceUrl, '_blank', 'noopener,noreferrer');
            }}
            className="text-slate-400 hover:text-blue-400"
          >
            <ExternalLink className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
