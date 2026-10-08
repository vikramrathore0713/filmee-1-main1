import { useEffect } from 'react';
import { installPosterPressFeedback } from '../utils/posterPressFeedback';
import '../src/styles/poster-press.css';

/** One delegated handler covers existing and lazily mounted poster links, including portals. */
export function PosterPressFeedback() {
    useEffect(() => installPosterPressFeedback(document), []);
    return null;
}
