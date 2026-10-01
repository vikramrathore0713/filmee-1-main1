// Exercise the real footer with delayed local pages, without account or database writes.
import { useCallback, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { InfiniteFeedFooter } from '../../../components/InfiniteFeedFooter';
import '../../../src/index.css';

function Fixture() {
    const [count, setCount] = useState(20);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);
    const [requests, setRequests] = useState(0);
    const inFlight = useRef(false);
    const failedOnce = useRef(false);
    const load = useCallback(() => {
        if (inFlight.current || count >= 45) return;
        inFlight.current = true;
        setLoading(true);
        setError(false);
        setRequests(value => value + 1);
        window.setTimeout(() => {
            if (location.search.includes('error') && !failedOnce.current) {
                failedOnce.current = true;
                setError(true);
            } else {
                setCount(value => Math.min(value + 20, 45));
            }
            inFlight.current = false;
            setLoading(false);
        }, 700);
    }, [count]);

    return <main className="mx-auto max-w-xl" data-requests={requests}>
        {Array.from({ length: count }, (_, index) => (
            <article key={index} className="flex h-48 items-center border-b border-white/10 px-6" aria-label={`Post ${index + 1}`}>
                Post {index + 1}
            </article>
        ))}
        <InfiniteFeedFooter hasMore={count < 45} loading={loading} error={error} itemCount={count} onLoad={load} />
    </main>;
}

createRoot(document.getElementById('root')!).render(<Fixture />);
