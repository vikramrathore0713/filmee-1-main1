import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Dropdown } from '../../../components/Dropdown';
import '../../../src/index.css';

function Fixture() {
    const [selected, setSelected] = useState(0);
    const [navigated, setNavigated] = useState(0);
    return <div style={{ minHeight: 2400, background: '#08080a', color: 'white', padding: '80px 20px 100px' }}>
        <header style={{ position: 'fixed', top: 0, left: 0, right: 0, height: 64, zIndex: 50, background: '#151419' }}>FILMEE</header>
        <p role="status">Selected {selected}; navigated {navigated}</p>
        {[true, false].map((short, index) => <article key={index} data-testid={short ? 'short-post' : 'tall-post'} onClick={() => setNavigated((value) => value + 1)} style={{ overflow: 'hidden', position: 'relative', border: '1px solid #555', marginTop: 24, padding: 12, height: short ? 180 : 580 }}>
            <p>{short ? 'Backrooms short post' : 'Long post'}</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: short ? 80 : 380 }}>
                <Dropdown onEdit={() => setSelected((value) => value + 1)} onDelete={() => setSelected((value) => value + 1)} onReport={() => setSelected((value) => value + 1)} />
            </div>
        </article>)}
        <button style={{ marginTop: 60 }}>Next control</button>
        <nav aria-label="Primary navigation" style={{ position: 'fixed', bottom: 0, left: 0, right: 0, height: 80, zIndex: 100, background: '#151419' }}>Home · Popular · Create · Notifications · Profile</nav>
    </div>;
}

createRoot(document.getElementById('root')!).render(<Fixture />);
