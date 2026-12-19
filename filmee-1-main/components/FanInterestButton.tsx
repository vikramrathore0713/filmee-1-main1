import { Heart } from 'lucide-react';
import { Link } from 'react-router-dom';

export function FanInterestButton({className='home-header-leaderboard'}:{className?:string}) {
    return <Link to="/filmee-interest" className={className} aria-label="FILMEE Interest" title="FILMEE Interest">
        <Heart aria-hidden="true" />
    </Link>;
}
