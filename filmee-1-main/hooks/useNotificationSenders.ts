import { useEffect, useMemo, useState } from 'react';
import { mockDb } from '../mockDb';
import type { Notification, User } from '../types';

/** One live profile per distinct visible sender, including historical notifications. */
export function useNotificationSenders(notifications: Notification[]) {
    const [profiles, setProfiles] = useState<Record<string, User | null>>({});
    const senderIds = JSON.stringify([...new Set(notifications.map(row => row.senderId).filter(Boolean))].sort());
    useEffect(() => {
        let active = true;
        const subscriptions = (JSON.parse(senderIds) as string[]).map(id => mockDb.subscribeToUser(id, profile => {
            if (active) setProfiles(current => ({ ...current, [id]: profile }));
        }));
        return () => { active = false; subscriptions.forEach(unsubscribe => unsubscribe()); };
    }, [senderIds]);
    return useMemo(() => notifications.flatMap(notification => {
        const profile = profiles[notification.senderId];
        // Undefined is still loading; null is an authoritative missing profile.
        if (profile === null || profile?.accountDeletionPending) return [];
        return [profile ? {
            ...notification, senderName: profile.displayName,
            senderUsername: profile.username, senderAvatar: profile.profileImageUrl,
        } : notification];
    }), [notifications, profiles]);
}
