import { useEffect, useRef, useState } from 'react';
import { haptic } from '../utils/haptics';

/** Keep every tap responsive, but serialize saves and coalesce intermediate toggles. */
export function usePostLike(scope: string, liked: boolean, likes: number, persist: () => Promise<unknown> | unknown,
    onError: (error: unknown) => void) {
    const createState = () => ({ scope, confirmed: liked, desired: liked, likes, pending: false,
        source: { liked, likes }, revision: 0 });
    const current = useRef(createState());
    if (current.current.scope !== scope) current.current = createState();
    const [display, setDisplay] = useState({ liked, likes, pending: false });
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const publish = (state: typeof current.current) => {
        if (mounted.current && current.current === state) setDisplay({
            liked: state.desired,
            likes: Math.max(0, state.likes + Number(state.desired) - Number(state.confirmed)),
            pending: state.pending,
        });
    };

    useEffect(() => {
        const state = current.current;
        state.source = { liked, likes };
        state.revision += 1;
        // Source acknowledgements must not replace newer, unsaved tap intent.
        if (state.pending) {
            state.likes = Math.max(0, likes + Number(state.confirmed) - Number(liked));
            publish(state); return;
        }
        state.confirmed = state.desired = liked;
        state.likes = likes;
        publish(state);
    }, [scope, liked, likes]);

    const toggle = () => {
        const state = current.current;
        state.desired = !state.desired;
        haptic('lightImpact');
        if (state.pending) { publish(state); return; }
        state.pending = true;
        publish(state);
        // Capture this post's persistence function so navigation cannot redirect a queued save.
        const save = persist;
        void (async () => {
            try {
                while (state.desired !== state.confirmed) {
                    const saving = !state.confirmed;
                    const revision = state.revision;
                    const result = await save() as { likes?: number } | undefined;
                    // An acknowledged live snapshot can also contain another member's
                    // concurrent like. Do not replace it with a guessed +/- 1 count.
                    state.likes = state.revision !== revision && state.source.liked === saving
                        ? state.source.likes
                        : typeof result?.likes === 'number' ? result.likes
                            : Math.max(0, state.likes + (saving ? 1 : -1));
                    state.confirmed = saving;
                    publish(state);
                }
            } catch (error) {
                state.desired = state.confirmed;
                if (mounted.current && current.current === state) {
                    haptic('error');
                    onError(error);
                }
            } finally {
                state.pending = false;
                publish(state);
            }
        })();
    };

    return { isLiked: display.liked, likes: display.likes, isPending: display.pending, toggle };
}
