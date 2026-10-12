import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ConversationThreadList } from '../../../components/ConversationThreadList';
import type { Comment } from '../../../types';
import '../../../src/index.css';

document.documentElement.classList.toggle('dark', !location.search.includes('light'));
const base = { dialogId: 'spacing', createdAt: '2025-12-24T12:00:00Z', likes: 0, likedBy: [] };
const rows: Comment[] = [
    { ...base, id: 'reference', userId: 'tabish', user: 'Tabish', username: 'SRKfan', text: 'Sure' },
    { ...base, id: 'long', userId: 'viewer', user: 'A Very Long Display Name That Still Fits Safely', username: 'a_very_long_username_that_should_not_overflow', text: 'A longer reply wraps naturally and keeps its reading column.\nThe next line stays aligned with the first.' },
    { ...base, id: 'nested', parentId: 'reference', userId: 'second', user: 'Second', username: 'second', text: 'A nested reply', createdAt: '2025-12-24T12:01:00Z' },
    { ...base, id: 'deep', parentId: 'nested', userId: 'third', user: 'Third', username: 'third', text: 'A deeper reply', createdAt: '2025-12-24T12:02:00Z' },
    { ...base, id: 'hidden', parentId: 'deep', userId: 'fourth', user: 'Fourth', username: 'fourth', text: 'An expanded reply', createdAt: '2025-12-24T12:03:00Z' },
];
function App() {
    const [comments, setComments] = useState(rows);
    const [expanded, setExpanded] = useState(new Set<string>());
    const [action, setAction] = useState('');
    return <main style={{ maxWidth: 640, padding: 12, margin: '0 auto', '--review-gutter': '12px' } as React.CSSProperties}>
        <ConversationThreadList comments={comments} currentUserId="viewer" currentUsername="viewer"
            expandedThreadIds={expanded} onExpandedThreadIdsChange={setExpanded}
            onReply={row => setAction(`Reply selected: ${row.user}`)}
            onLike={row => setComments(previous => previous.map(item => item.id === row.id ? { ...item, likes: item.likedBy?.includes('viewer') ? 0 : 1, likedBy: item.likedBy?.includes('viewer') ? [] : ['viewer'] } : item))}
            onEdit={row => setAction(`Edit selected: ${row.id}`)} onDelete={row => setAction(`Delete selected: ${row.id}`)}/>
        <p role="status">{action}</p>
    </main>;
}
createRoot(document.getElementById('root')!).render(<MemoryRouter><App/></MemoryRouter>);
