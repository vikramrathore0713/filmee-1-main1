import type { Notification, User } from '../types';

/** Keep badges in sync with sender deletion, even for old orphaned notices. */
export function watchNotificationActors(subscribe: (id: string, callback: (profile: User | null) => void) => () => void, onChange: (rows: Notification[]) => void) {
    let rows: Notification[] = [];
    let active = true;
    const actors = new Map<string, { profile?: User | null; unsubscribe?: () => void }>();
    const publish = () => {
        if (active) onChange(rows.filter(row => {
            const profile = actors.get(row.senderId)?.profile;
            return profile !== null && !profile?.accountDeletionPending;
        }));
    };
    return {
        update(next: Notification[]) {
            if (!active) return;
            rows = next;
            const ids = new Set(rows.map(row => row.senderId).filter(Boolean));
            for (const [id, actor] of actors) if (!ids.has(id)) {
                actors.delete(id);
                actor.unsubscribe?.();
            }
            for (const id of ids) if (!actors.has(id)) {
                const actor: { profile?: User | null; unsubscribe?: () => void } = {};
                actors.set(id, actor);
                actor.unsubscribe = subscribe(id, profile => {
                    if (!active || actors.get(id) !== actor) return;
                    actor.profile = profile;
                    publish();
                });
            }
            publish();
        },
        dispose() {
            active = false;
            for (const actor of actors.values()) actor.unsubscribe?.();
            actors.clear();
        },
    };
}
