import { TitleLanguageMenu } from '../../../components/TitleLanguageMenu';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
export default function Destination() {
    const navigate = useNavigate();
    const [tab, setTab] = useState('Movies');
    const [language, setLanguage] = useState('');
    return <main className="min-h-dvh bg-background p-6" data-test-popular>
        <h1>Popular titles</h1><button onClick={() => setTab(tab === 'Movies' ? 'Series' : 'Movies')}>Tab: {tab}</button>
        <TitleLanguageMenu label="Movies" options={[{code:'en',label:'English'},{code:'hi',label:'Hindi'}]} value={language} loading={false} onChange={setLanguage} onOpen={() => {}} />
        <button onClick={() => navigate('/movie/42')}>Open title details</button>
        {Array.from({length: 15}, (_, index) => <section className="h-52" key={index}>Popular title {index}</section>)}
    </main>;
}
