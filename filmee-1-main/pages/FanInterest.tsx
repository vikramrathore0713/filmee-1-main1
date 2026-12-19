import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Search, X } from 'lucide-react';
import { FilmeeInterest } from '../components/FilmeeInterest';

export default function FanInterest() {
    const [searching, setSearching] = useState(false);
    const [query, setQuery] = useState('');
    return <div className="mx-auto max-w-2xl px-4 pb-28" style={{paddingTop:'calc(env(safe-area-inset-top, 0px) + 12px)'}}>
        <header className="mb-4 flex items-center gap-2">
            <Link className="grid h-11 w-11 place-items-center rounded-full hover:bg-muted" to="/home" aria-label="Back to home"><ArrowLeft size={21}/></Link>
            {searching
                ? <input autoFocus type="search" aria-label="Search movies" placeholder="Search movies" className="min-w-0 flex-1 rounded-xl bg-muted px-3 py-2" value={query} onChange={e=>setQuery(e.target.value)}/>
                : <h1 className="flex-1 text-xl font-semibold">FILMEE Interest</h1>}
            <button className="grid h-11 w-11 place-items-center rounded-full hover:bg-muted" aria-label={searching?'Close search':'Search movies'}
                onClick={()=>{setSearching(!searching);setQuery('');}}>{searching?<X size={21}/>:<Search size={21}/>}</button>
        </header>
        <FilmeeInterest query={query}/>
    </div>;
}
