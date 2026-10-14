import {Flame} from 'lucide-react';
import {useNavigate} from 'react-router-dom';
import '../src/styles/bms-tracker-entry.css';
export function BmsTrackerButton({className='home-header-leaderboard',variant='header'}:{className?:string;variant?:'header'|'landing'}){
 const navigate=useNavigate();
 const prepare=()=>{void import('../pages/BmsTracker').catch(()=>undefined);};
 return <button type="button" className={className} data-bms-tracker-entry={variant} aria-label="BMS Interest Tracker" title="BMS Interest" onPointerEnter={prepare} onFocus={prepare} onClick={()=>navigate('/bms-tracker')}><Flame aria-hidden="true">{variant==='landing' && <path className="bms-flame-core" d="M12 11.5c.1 1.7 2.5 2.9 2.5 4.7a2.5 2.5 0 0 1-5 0c0-1.7 1.8-2.8 2.5-4.7Z"/>}</Flame></button>;
}
