import React, { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GlassHeader } from '../components/GlassHeader';

beforeAll(() => {
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
        configurable: true,
        value: vi.fn(),
    });
});

function LocationProbe() {
    return <output aria-label="Current route">{useLocation().pathname}</output>;
}

function HeaderHarness({
    searchPresentation,
    initialResults = [],
    onCalendar = vi.fn(),
    searchLeadingAction,
}: {
    searchPresentation?: 'inline' | 'collapsible';
    initialResults?: any[];
    onCalendar?: () => void;
    searchLeadingAction?: React.ReactNode;
}) {
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<any[]>(initialResults);
    const [users, setUsers] = useState<any[]>([]);
    const [people, setPeople] = useState<any[]>([]);

    return (
        <>
            <GlassHeader
                searchPresentation={searchPresentation}
                searchQuery={query}
                setSearchQuery={setQuery}
                performSearch={(event) => event.preventDefault()}
                searchResults={results}
                setSearchResults={setResults}
                userSearchResults={users}
                setUserSearchResults={setUsers}
                celebritySearchResults={people}
                setCelebritySearchResults={setPeople}
                searchLeadingAction={searchLeadingAction}
                actionButton={<button type="button" aria-label="Release calendar" onClick={onCalendar}>Calendar</button>}
            />
            <LocationProbe />
        </>
    );
}

function renderHeader(props: React.ComponentProps<typeof HeaderHarness> = {}) {
    return render(
        <MemoryRouter initialEntries={['/home']}>
            <HeaderHarness {...props} />
        </MemoryRouter>,
    );
}

describe('GlassHeader collapsible search', () => {
    it('places the leading Experience action before search and retains the calendar after it', async () => {
        const onExperience = vi.fn();
        const user = userEvent.setup();
        renderHeader({
            searchPresentation: 'collapsible',
            searchLeadingAction: <button type="button" aria-label="Experience" onClick={onExperience}><svg aria-hidden="true" /></button>,
        });
        const experience = screen.getByRole('button', { name: 'Experience' });
        const search = screen.getByRole('button', { name: 'Search titles or people' });
        const calendar = screen.getByRole('button', { name: 'Release calendar' });
        expect(experience.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(search.compareDocumentPosition(calendar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(experience).toHaveTextContent('');
        await user.click(experience);
        expect(onExperience).toHaveBeenCalledOnce();
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        await user.click(search);
        expect(screen.getByRole('combobox')).toHaveFocus();
    });

    it('starts as an icon beside the supplied action, then expands and focuses the search field', async () => {
        const user = userEvent.setup();
        const { container } = renderHeader({ searchPresentation: 'collapsible' });

        const trigger = screen.getByRole('button', { name: 'Search titles or people' });
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        expect(screen.getByRole('button', { name: 'Release calendar' })).toBeInTheDocument();
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        expect(container.querySelector('[data-home-tour-anchor="search"]')).toContainElement(trigger);

        await user.click(trigger);

        const input = screen.getByRole('combobox', { name: /search titles/i });
        expect(input).toHaveFocus();
        expect(screen.getByRole('button', { name: 'Close search' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Release calendar' })).toBeInTheDocument();
    });

    it('clears and collapses on Escape, the close button, and an outside pointer', async () => {
        const user = userEvent.setup();
        const onCalendar = vi.fn();
        renderHeader({ searchPresentation: 'collapsible', onCalendar });

        await user.click(screen.getByRole('button', { name: 'Search titles or people' }));
        await user.type(screen.getByRole('combobox'), 'matrix');
        await user.keyboard('{Escape}');

        let trigger = screen.getByRole('button', { name: 'Search titles or people' });
        await waitFor(() => expect(trigger).toHaveFocus());
        await user.click(trigger);
        expect(screen.getByRole('combobox')).toHaveValue('');

        await user.type(screen.getByRole('combobox'), 'alien');
        await user.click(screen.getByRole('button', { name: 'Close search' }));
        trigger = screen.getByRole('button', { name: 'Search titles or people' });
        await waitFor(() => expect(trigger).toHaveFocus());

        await user.click(trigger);
        await user.type(screen.getByRole('combobox'), 'heat');
        await user.click(screen.getByRole('button', { name: 'Release calendar' }));

        expect(onCalendar).toHaveBeenCalledOnce();
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        trigger = screen.getByRole('button', { name: 'Search titles or people' });
        await waitFor(() => expect(trigger).toHaveFocus());
        await user.click(trigger);
        expect(screen.getByRole('combobox')).toHaveValue('');
    });

    it('preserves suggestion keyboard navigation and closes after selection', async () => {
        const user = userEvent.setup();
        renderHeader({
            searchPresentation: 'collapsible',
            initialResults: [{ id: 42, title: 'The Answer', release_date: '2026-01-01' }],
        });

        await user.click(screen.getByRole('button', { name: 'Search titles or people' }));
        const input = screen.getByRole('combobox');
        expect(screen.getByRole('option', { name: /The Answer/i })).toBeInTheDocument();

        await user.type(input, 'answer');
        await user.keyboard('{ArrowDown}{Enter}');

        expect(screen.getByLabelText('Current route')).toHaveTextContent('/movie/42');
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    });

    it('keeps the existing inline presentation as the default', async () => {
        const user = userEvent.setup();
        renderHeader();

        const input = screen.getByRole('combobox', { name: /search titles/i });
        expect(input).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Search titles or people' })).not.toBeInTheDocument();

        await user.type(input, 'dune');
        await user.keyboard('{Escape}');
        expect(input).toBeInTheDocument();
        expect(input).toHaveValue('');
    });
});
