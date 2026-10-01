import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useSessionViewState } from '../utils/useSessionViewState';

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
function View({ identity }: { identity: string }) {
    const [count, setCount] = useSessionViewState(identity, 20, isCount);
    return <button onClick={() => setCount(previous => previous + 20)}>Showing {count}</button>;
}

describe('session view memory', () => {
    it('keeps expanded content across remounts and isolates route/account identities', () => {
        const view = render(<View identity="member-a:profile-one" />);
        fireEvent.click(screen.getByRole('button', { name: 'Showing 20' }));
        view.unmount();
        const returnView = render(<View identity="member-a:profile-one" />);
        expect(screen.getByRole('button', { name: 'Showing 40' })).toBeVisible();
        returnView.rerender(<View identity="member-a:profile-two" />);
        expect(screen.getByRole('button', { name: 'Showing 20' })).toBeVisible();
        returnView.rerender(<View identity="member-b:profile-one" />);
        expect(screen.getByRole('button', { name: 'Showing 20' })).toBeVisible();
        returnView.rerender(<View identity="member-a:profile-one" />);
        expect(screen.getByRole('button', { name: 'Showing 40' })).toBeVisible();
    });

    it('rejects invalid stored state and keeps controls usable when storage is unavailable', () => {
        sessionStorage.setItem('filmee:view:broken', '"not a count"');
        render(<View identity="broken" />);
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage disabled'); });
        fireEvent.click(screen.getByRole('button', { name: 'Showing 20' }));
        expect(screen.getByRole('button', { name: 'Showing 40' })).toBeVisible();
    });
});
