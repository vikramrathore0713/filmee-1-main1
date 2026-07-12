import React, { useEffect, useState } from "react";
import { Calendar, Clock, ExternalLink, Film, Share2 } from "lucide-react";
import { Modal, ModalContent } from "./ui";
import { NewsArticle } from "../types";

function ArticleHero({ article }: { article: NewsArticle }) {
    const [failed, setFailed] = useState(false);

    useEffect(() => setFailed(false), [article.imageUrl]);

    if (!article.imageUrl || failed) {
        return (
            <div className="flex h-full w-full items-center justify-center bg-muted text-muted-foreground" aria-hidden="true">
                <Film className="h-12 w-12" />
            </div>
        );
    }

    return (
        <img
            src={article.imageUrl}
            className="h-full w-full object-cover object-top"
            alt=""
            onError={() => setFailed(true)}
        />
    );
}

export function NewsDetailsModal({ article, isOpen, onClose }: { article: NewsArticle | null; isOpen: boolean; onClose: () => void }) {
    const [shareStatus, setShareStatus] = useState('Share');

    useEffect(() => setShareStatus('Share'), [article?.id]);

    if (!article) return null;

    const handleShare = async () => {
        try {
            if (navigator.share) {
                await navigator.share({ title: article.title, text: article.summary, url: article.sourceUrl });
                return;
            }
            await navigator.clipboard.writeText(article.sourceUrl);
            setShareStatus('Link copied');
        } catch (error) {
            if ((error as DOMException)?.name !== 'AbortError') setShareStatus('Could not share');
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} className="max-w-2xl" ariaLabel={article.title}>
            <ModalContent onClose={onClose} className="max-h-[92dvh] border-border bg-card p-0 text-foreground">
                <article aria-labelledby="news-detail-title" className="flex min-h-0 flex-col overflow-y-auto">
                    <div className="relative h-60 w-full shrink-0 overflow-hidden bg-muted sm:h-72">
                        <ArticleHero article={article} />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/20" aria-hidden="true" />
                        <div className="absolute inset-x-0 bottom-0 p-5 pr-14 sm:p-7 sm:pr-16">
                            <span className="mb-3 inline-flex rounded-full border border-white/15 bg-black/45 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white backdrop-blur-md">
                                {article.sourceName}
                            </span>
                            <h2 id="news-detail-title" className="line-clamp-3 text-xl font-extrabold leading-tight text-white sm:text-3xl">{article.title}</h2>
                        </div>
                    </div>

                    <div className="space-y-6 p-5 sm:p-7">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border pb-4 text-xs font-semibold text-muted-foreground">
                            <span className="flex items-center gap-1.5"><Calendar className="h-4 w-4" /> {article.publishedAt}</span>
                            {article.readTime && <span className="flex items-center gap-1.5"><Clock className="h-4 w-4" /> {article.readTime}</span>}
                            <button
                                type="button"
                                onClick={handleShare}
                                className="ml-auto flex min-h-11 items-center gap-2 rounded-lg px-3 font-bold text-primary transition-colors hover:bg-primary/10"
                                aria-label={`Share ${article.title}`}
                            >
                                <Share2 className="h-4 w-4" /> {shareStatus}
                            </button>
                        </div>

                        <p className="whitespace-pre-line text-[15px] leading-7 text-foreground/85 sm:text-base">
                            {article.content || article.summary}
                        </p>

                        {article.sourceUrl && (
                            <a
                                href={article.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-extrabold text-primary-foreground transition-[transform,filter] ease-out [transition-duration:120ms] hover:brightness-110 active:scale-[0.99]"
                                aria-label={`Read the full article at ${article.sourceName}`}
                            >
                                Read full article <ExternalLink className="h-4 w-4" />
                            </a>
                        )}
                    </div>
                </article>
            </ModalContent>
        </Modal>
    );
}
