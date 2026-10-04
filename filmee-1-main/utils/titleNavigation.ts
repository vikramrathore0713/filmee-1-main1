import type { NavigateFunction } from 'react-router-dom';
import type { Movie } from '../types';

/** Pass public title information already painted in the source card. */
export function openTitle(navigate: NavigateFunction, title: Movie) {
    const media = title.media_type === 'tv' ? 'tv' : 'movie';
    navigate(`/${media}/${title.id}`, {state: {titleSeed: {...title, id: String(title.id), media_type: media}}});
}
