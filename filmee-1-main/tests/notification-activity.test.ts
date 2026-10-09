import { expect, it, vi } from 'vitest';
import { watchNotificationActors } from '../utils/notificationActivity';
import type { Notification, User } from '../types';

it('removes all unread activity from missing or deleting senders and keeps other members’ alerts', () => {
    const listeners = new Map<string, (profile: User | null) => void>();
    const receive = vi.fn();
    const stop = vi.fn();
    const subscribe = vi.fn((id, callback) => { listeners.set(id, callback); return stop; });
    const actor = watchNotificationActors(subscribe, receive);
    const rows = [{ id: 'one', senderId: 'deleted' }, { id: 'two', senderId: 'deleted' }, { id: 'three', senderId: 'other' }] as Notification[];
    actor.update(rows);
    expect(subscribe).toHaveBeenCalledTimes(2);
    listeners.get('deleted')!({ id: 'deleted', accountDeletionPending: true } as User);
    expect(receive).toHaveBeenLastCalledWith([rows[2]]);
    listeners.get('deleted')!(null);
    expect(receive).toHaveBeenLastCalledWith([rows[2]]);
    actor.update(rows.slice(1));
    expect(subscribe).toHaveBeenCalledTimes(2);
    actor.dispose();
    expect(stop).toHaveBeenCalledTimes(2);
    receive.mockClear(); listeners.get('other')!(null);
    expect(receive).not.toHaveBeenCalled();
});

it('releases removed actors and ignores callbacks from an obsolete subscription', () => {
    const updates: Array<(profile: User | null) => void> = [];
    const stop = vi.fn(); const receive = vi.fn();
    const actor = watchNotificationActors((_id, callback) => { updates.push(callback); return stop; }, receive);
    const rows = [{ id: 'notice', senderId: 'sender' }] as Notification[];
    actor.update(rows); actor.update([]); actor.update(rows);
    expect(stop).toHaveBeenCalledOnce();
    updates[0](null);
    expect(receive).toHaveBeenLastCalledWith(rows);
    updates[1](null);
    expect(receive).toHaveBeenLastCalledWith([]);
    actor.dispose();
});
