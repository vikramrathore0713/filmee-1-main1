import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { GlassFeedCard } from '../../../components/GlassFeedCard';
import '../../../src/index.css';

document.documentElement.className = 'dark';
const params = new URLSearchParams(location.search);
const width = Number(params.get('width') || 1200);
const height = Number(params.get('height') || 900);
const image = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#294561"/><path d="M0 0H${width}V${height}H0Z" fill="none" stroke="#f8dd73" stroke-width="24"/><text x="50%" y="40" text-anchor="middle" fill="white">TOP EDGE</text><text x="50%" y="${height - 25}" text-anchor="middle" fill="white">BOTTOM EDGE</text><circle cx="${width / 2}" cy="${height / 2}" r="80" fill="#b67095"/></svg>`)}`;
createRoot(document.getElementById('root')!).render(<MemoryRouter>
    <main style={{ maxWidth: 700, margin: '0 auto' }}>
        <GlassFeedCard id="fixture-photo" variant={params.get('variant') === 'default' ? 'default' : 'home'}
            user={{ id: 'fixture-owner', name: 'Photo owner', username: 'photoowner', avatar: image }}
            content="The entire uploaded image should be visible." timestamp="1m" image={image}
            stats={{ likes: 0, retweets: 0, comments: 0 }} />
    </main>
</MemoryRouter>);
