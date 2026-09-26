import React, { useCallback, useEffect, useState } from 'react';
import { ImageOff, LoaderCircle, RotateCcw, X } from 'lucide-react';
import type { ProfileCover } from '../types';
import { mockDb } from '../mockDb';
import { buildProfileCoverCandidates } from '../utils/profileCover';
import { Button, Modal } from './ui';

export function ProfileCoverPicker({
  isOpen,
  userId,
  currentCover,
  onClose,
  onSave,
}: {
  isOpen: boolean;
  userId: string;
  currentCover?: ProfileCover | null;
  onClose: () => void;
  onSave: (cover: ProfileCover | null) => Promise<void>;
}) {
  const [candidates, setCandidates] = useState<ProfileCover[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const [reviews, watched, watchlist] = await Promise.all([
        mockDb.getUserReviews(userId),
        mockDb.getUserMoviesByUserId(userId, 'watched'),
        mockDb.getUserMoviesByUserId(userId, 'watchlist'),
      ]);
      setCandidates(buildProfileCoverCandidates(reviews, watched, watchlist));
      setStatus('ready');
    } catch (error) {
      console.error('[Profile cover] Unable to load candidates', error);
      setStatus('error');
    }
  }, [userId]);

  useEffect(() => {
    if (isOpen) void load();
  }, [isOpen, load]);

  const select = async (cover: ProfileCover | null) => {
    setSavingKey(cover ? `${cover.mediaType}:${cover.movieId}` : 'remove');
    try {
      await onSave(cover);
      onClose();
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} ariaLabel="Choose profile cover" className="max-w-3xl">
      <div className="max-h-[min(44rem,92dvh)] overflow-hidden rounded-[18px] border border-border bg-card shadow-2xl">
        <header className="flex min-h-16 items-center justify-between border-b border-border px-5">
          <div><p className="section-eyebrow">Profile artwork</p><h2 className="mt-1 text-lg font-extrabold">Choose a cover</h2></div>
          <button type="button" onClick={onClose} aria-label="Close cover picker" className="icon-button"><X className="h-5 w-5" /></button>
        </header>
        <div className="max-h-[calc(min(44rem,92dvh)-4rem)] overflow-y-auto p-5" data-modal-scroll>
          {status === 'loading' && <div className="grid min-h-56 place-items-center text-muted-foreground"><LoaderCircle className="h-7 w-7 animate-spin" aria-label="Loading covers" /></div>}
          {status === 'error' && (
            <div className="grid min-h-56 place-items-center text-center"><div><ImageOff className="mx-auto h-8 w-8 text-muted-foreground" /><h3 className="mt-4 font-bold">Covers could not be loaded</h3><p className="mt-1 text-sm text-muted-foreground">Your current cover is unchanged.</p><Button className="mt-5" variant="secondary" onClick={() => void load()}><RotateCcw className="mr-2 h-4 w-4" />Retry</Button></div></div>
          )}
          {status === 'ready' && candidates.length === 0 && <div className="grid min-h-56 place-items-center text-center"><div><ImageOff className="mx-auto h-8 w-8 text-muted-foreground" /><h3 className="mt-4 font-bold">No eligible artwork yet</h3><p className="mt-1 max-w-sm text-sm text-muted-foreground">Review, watch, or save a title with backdrop artwork to use it here.</p></div></div>}
          {status === 'ready' && candidates.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {candidates.map((cover) => {
                const key = `${cover.mediaType}:${cover.movieId}`;
                const selected = currentCover?.movieId === cover.movieId && currentCover.mediaType === cover.mediaType;
                return <button key={key} type="button" disabled={savingKey !== null} onClick={() => void select(cover)} className={`group relative aspect-[16/7] min-h-24 overflow-hidden rounded-[14px] border text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${selected ? 'border-primary' : 'border-border'}`}>
                  <img src={cover.imageUrl} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.025]" />
                  <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-transparent" />
                  <span className="absolute inset-x-3 bottom-3 truncate text-sm font-bold text-white">{cover.title}</span>
                  {selected && <span className="absolute right-3 top-3 rounded-full bg-primary px-2 py-1 text-[10px] font-extrabold text-white">CURRENT</span>}
                </button>;
              })}
            </div>
          )}
          {currentCover && status !== 'loading' && <Button variant="ghost" className="mt-5 text-red-500" disabled={savingKey !== null} onClick={() => void select(null)}>Remove cover</Button>}
        </div>
      </div>
    </Modal>
  );
}
