import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { MentionText } from '../components/MentionText';
import { ExpandableText } from '../components/ExpandableText';
import { MovieMediaSection } from '../components/movie-details/MovieMediaSection';
import { VideoModal } from '../components/VideoModal';

function CurrentPath() {
    const location = useLocation();
    return <output aria-label="Current path">{location.pathname}</output>;
}

describe('semantic navigation and media controls', () => {
    it('preserves paragraph breaks in shortened and expanded text with mention controls', async () => {
        const user = userEvent.setup();
        const text = 'A quiet first scene.\n\nAsk @ava about the ending of this film.';
        const { container } = render(<MemoryRouter><ExpandableText text={text} wordLimit={6} /></MemoryRouter>);
        const preview = () => container.querySelector('.whitespace-pre-wrap')!;
        expect(preview().textContent).toBe('A quiet first scene.\n\nAsk @ava…');
        await user.click(screen.getByRole('button', { name: 'Show more' }));
        expect(preview().textContent).toBe(text);
        expect(screen.getByRole('button', { name: '@ava' })).toBeVisible();
        await user.click(screen.getByRole('button', { name: 'Show less' }));
        expect(preview().textContent).toBe('A quiet first scene.\n\nAsk @ava…');
    });

    it('makes user mentions and movie tags keyboard-operable buttons', async () => {
        const user = userEvent.setup();
        render(
            <MemoryRouter>
                <MentionText
                    text="Ask @ava about Arrival (2016)"
                    movieTags={[{
                        id: '329865',
                        title: 'Arrival',
                        tagName: 'arrival',
                        displayTitle: 'Arrival (2016)',
                        media_type: 'movie',
                        year: '2016',
                    }]}
                />
                <CurrentPath />
            </MemoryRouter>,
        );

        const mention = screen.getByRole('button', { name: '@ava' });
        mention.focus();
        await user.keyboard('{Enter}');
        expect(screen.getByLabelText('Current path')).toHaveTextContent('/profile/ava');

        const movie = screen.getByRole('button', { name: 'Arrival (2016)' });
        movie.focus();
        await user.keyboard(' ');
        expect(screen.getByLabelText('Current path')).toHaveTextContent('/movie/329865');
    });

    it('activates and focuses media tabs with arrow, Home, and End keys', async () => {
        const user = userEvent.setup();
        render(
            <MovieMediaSection
                videos={[{ key: 'trailer', name: 'Official trailer' }]}
                photos={[{ id: 'photo', imageUrl: '/photo.jpg', alt: 'Production still' }]}
            />,
        );

        const videosTab = screen.getByRole('tab', { name: /Videos/ });
        const photosTab = screen.getByRole('tab', { name: /Photos/ });
        videosTab.focus();

        await user.keyboard('{ArrowRight}');
        expect(photosTab).toHaveFocus();
        expect(photosTab).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('img', { name: 'Production still' })).toBeInTheDocument();

        await user.keyboard('{Home}');
        expect(videosTab).toHaveFocus();
        expect(videosTab).toHaveAttribute('aria-selected', 'true');

        await user.keyboard('{End}');
        expect(photosTab).toHaveFocus();
        expect(photosTab).toHaveAttribute('aria-selected', 'true');

        await user.keyboard('{ArrowLeft}');
        expect(videosTab).toHaveFocus();
        expect(videosTab).toHaveAttribute('aria-selected', 'true');
    });

    it('derives video labels from media events and supports keyboard pause', async () => {
        const user = userEvent.setup();
        const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
        const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);

        render(<VideoModal isOpen onClose={vi.fn()} videoUrl="/clip.mp4" />);

        await waitFor(() => expect(playSpy).toHaveBeenCalled());
        const video = screen.getByLabelText('Fullscreen video') as HTMLVideoElement;
        let paused = false;
        Object.defineProperty(video, 'paused', {
            configurable: true,
            get: () => paused,
        });
        pauseSpy.mockImplementation(function (this: HTMLMediaElement) {
            paused = true;
            this.dispatchEvent(new Event('pause'));
        });

        fireEvent.play(video);
        const pauseButtons = screen.getAllByRole('button', { name: 'Pause video' });
        pauseButtons[0].focus();
        await user.keyboard(' ');

        expect(pauseSpy).toHaveBeenCalledOnce();
        expect(screen.getAllByRole('button', { name: 'Play video' })).toHaveLength(2);
        expect(screen.getByRole('button', { name: 'Close video' })).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Mute video' }));
        expect(screen.getByRole('button', { name: 'Unmute video' })).toBeInTheDocument();
    });
});
