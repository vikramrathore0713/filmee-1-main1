import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ProfileInterestRail } from '../components/ProfileInterestRail';
import type { MovieInterest } from '../types';

const interests: MovieInterest[] = [{
    id: 'viewer_42_interest', userId: 'viewer', movieId: '42', status: 'interested',
    dateAdded: '2026-10-02T10:00:00.000Z',
    movie: {
        id: '42', title: 'Future Film', year: 2027, poster: '/poster.jpg', backdrop: '/backdrop.jpg',
        release_date: '2027-03-19', media_type: 'movie',
    },
}];

describe('profile interest rail', () => {
    it('shows compact release cards and opens the selected movie', () => {
        const onOpenMovie = vi.fn();
        render(<ProfileInterestRail interests={interests} onOpenMovie={onOpenMovie} />);

        expect(screen.getByRole('heading', { name: 'Interested in' })).toBeInTheDocument();
        const card = screen.getByRole('listitem', { name: /Open Future Film, releases Mar 19, 2027/i });
        expect(card).toHaveClass('snap-start');
        expect(screen.getByText('Mar 19, 2027')).toBeInTheDocument();
        fireEvent.click(card);
        expect(onOpenMovie).toHaveBeenCalledWith('42');
    });

    it('stays hidden when a user has no upcoming interests', () => {
        const { container } = render(<ProfileInterestRail interests={[]} onOpenMovie={vi.fn()} />);
        expect(container).toBeEmptyDOMElement();
    });
});
