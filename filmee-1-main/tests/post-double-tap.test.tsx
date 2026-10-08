import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlassFeedCard } from '../components/GlassFeedCard';

type CardProps = React.ComponentProps<typeof GlassFeedCard>;
const baseProps: CardProps = {
  id: 'review-taps',
  user: { name: 'Avery Stone', username: 'avery', avatar: 'avery.jpg' },
  content: 'The ending changes everything that came before it.',
  timestamp: '2m',
  stats: { likes: 7, retweets: 4, comments: 2 },
  movie: { title: 'The Last Horizon', year: 2026, rating: 3, poster: 'poster.jpg', backdrop: 'backdrop.jpg' },
};
const renderCard = (props: Partial<CardProps>) => render(
  <MemoryRouter><GlassFeedCard {...baseProps} {...props} /></MemoryRouter>,
);

describe('review and dialog tap arbitration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('PointerEvent', MouseEvent);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it('does no scroll work for idle cards and detaches cancellation after the tapped card opens', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const onOpen = vi.fn();
    renderCard({ onLike: vi.fn(), onClick: onOpen });
    const scrollCalls = () => add.mock.calls.filter(([type]) => type === 'scroll');
    expect(scrollCalls()).toHaveLength(0);
    fireEvent.click(screen.getByRole('article'), { detail: 1, clientX: 120, clientY: 160 });
    expect(scrollCalls()).toHaveLength(0);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  for (const variant of ['home', 'default'] as const) {
    it(`opens ${variant} reviews immediately from text, padding and keyboard without a double-tap timer`, () => {
      const onOpen = vi.fn();
      const onLike = vi.fn();
      renderCard({ variant, onLike, onClick: onOpen });
      const card = screen.getByRole('article');
      fireEvent.click(screen.getByText(baseProps.content), { detail: 1 });
      expect(onOpen).toHaveBeenCalledTimes(1);
      fireEvent.click(card, { detail: 1 });
      expect(onOpen).toHaveBeenCalledTimes(2);
      fireEvent.keyDown(card, { key: 'Enter' });
      expect(onOpen).toHaveBeenCalledTimes(3);
      expect(onLike).not.toHaveBeenCalled();
    });

    for (const kind of ['dialog']) {
      for (const interval of [80, 600]) {
        it(`likes ${variant} ${kind} text at a ${interval}ms tap interval without opening it`, async () => {
          const onLike = vi.fn();
          const onOpen = vi.fn();
          renderCard({ variant, movie: kind === 'dialog' ? undefined : baseProps.movie, onLike, onClick: onOpen });
          const text = screen.getByText(baseProps.content);
          fireEvent.click(text, { detail: 1, clientX: 120, clientY: 160 });
          await advance(interval);
          expect(onOpen).not.toHaveBeenCalled();
          // Mobile browsers need not increment the native click count.
          fireEvent.click(text, { detail: 1, clientX: 124, clientY: 164 });
          await advance(750);
          expect(onLike).toHaveBeenCalledTimes(1);
          expect(onOpen).not.toHaveBeenCalled();
          expect(screen.getByRole('button', { name: 'Unlike. 8 likes' })).toHaveAttribute('aria-pressed', 'true');
        });
      }
      it(`opens a ${variant} ${kind} from one tap on its empty area`, async () => {
        const onOpen = vi.fn();
        const onLike = vi.fn();
        renderCard({ variant, movie: kind === 'dialog' ? undefined : baseProps.movie, onLike, onClick: onOpen });
        fireEvent.click(screen.getByRole('article'), { detail: 1, clientX: 120, clientY: 160 });
        await advance(750);
        expect(onOpen).toHaveBeenCalledTimes(1);
        expect(onLike).not.toHaveBeenCalled();
      });
    }
    for (const surface of ['profile', 'attached image']) {
      it(`likes the ${surface} of a ${variant} post without navigating or unliking on repetition`, async () => {
        const onLike = vi.fn();
        const onOpen = vi.fn();
        const onMovieClick = vi.fn();
        const onUserClick = vi.fn();
        renderCard({ variant, image: 'attachment.jpg', movie: surface === 'attached image' ? undefined : baseProps.movie, onLike, onClick: onOpen, onMovieClick, onUserClick });
        const target = surface === 'profile' ? screen.getByText('@avery') : screen.getByAltText('Post content');
        for (let repeat = 0; repeat < 2; repeat++) {
          fireEvent.click(target, { detail: 1, clientX: 100, clientY: 100 });
          await advance(500);
          fireEvent.click(target, { detail: 1, clientX: 104, clientY: 104 });
          await advance(750);
        }
        expect(onLike).toHaveBeenCalledTimes(1);
        expect(onOpen).not.toHaveBeenCalled();
        expect(onMovieClick).not.toHaveBeenCalled();
        expect(onUserClick).not.toHaveBeenCalled();
      });
    }
    for (const cancel of ['scroll', 'pointer movement', 'pointer cancellation', 'action pointer-down']) {
      it(`cancels a ${variant} post's queued open on ${cancel}`, async () => {
        const onOpen = vi.fn();
        renderCard({ variant, movie: undefined, onLike: vi.fn(), onClick: onOpen, onComment: vi.fn() });
        const text = screen.getByText(baseProps.content);
        fireEvent.click(text, { detail: 1, clientX: 100, clientY: 100 });
        if (cancel === 'scroll') {
          vi.stubGlobal('scrollY', 120);
          fireEvent.scroll(window);
        }
        else if (cancel === 'action pointer-down') fireEvent.pointerDown(screen.getByRole('button', { name: 'Reply. 2 replies' }), { button: 0 });
        else {
          fireEvent.pointerDown(text, { button: 0, clientX: 100, clientY: 100 });
          if (cancel === 'pointer movement') fireEvent.pointerMove(text, { clientX: 100, clientY: 150 });
          else fireEvent.pointerCancel(text);
        }
        await advance(750);
        expect(onOpen).not.toHaveBeenCalled();
      });
    }
    it(`keeps a ${variant} double tap after an already completed scroll`, async () => {
      const onLike = vi.fn();
      const onOpen = vi.fn();
      renderCard({ variant, movie: undefined, onLike, onClick: onOpen });
      const text = screen.getByText(baseProps.content);
      fireEvent.click(text, { detail: 1, clientX: 100, clientY: 100 });
      fireEvent.scroll(window);
      await advance(500);
      fireEvent.click(text, { detail: 1, clientX: 100, clientY: 100 });
      await advance(750);
      expect(onLike).toHaveBeenCalledTimes(1);
      expect(onOpen).not.toHaveBeenCalled();
    });
    it(`opens ${variant} movie posters immediately without waiting for the like timer`, async () => {
      const onMovieClick = vi.fn();
      const onLike = vi.fn();
      renderCard({ variant, onLike, onMovieClick });
      fireEvent.click(screen.getByRole('button', { name: `Open ${baseProps.movie?.title}` }), { detail: 1 });
      expect(onMovieClick).toHaveBeenCalledTimes(1);
      await advance(750);
      expect(onMovieClick).toHaveBeenCalledTimes(1);
      expect(onLike).not.toHaveBeenCalled();
    });
    it(`keeps keyboard movie activation immediate for ${variant} posts`, () => {
      const onMovieClick = vi.fn();
      renderCard({ variant, onLike: vi.fn(), onMovieClick });
      fireEvent.click(screen.getByRole('button', { name: `Open ${baseProps.movie?.title}` }), { detail: 0 });
      expect(onMovieClick).toHaveBeenCalledTimes(1);
    });
  }
});
