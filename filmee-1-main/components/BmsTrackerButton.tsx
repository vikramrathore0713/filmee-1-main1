import {Flame} from 'lucide-react';
import {useNavigate} from 'react-router-dom';
import '../src/styles/bms-tracker-entry.css';
export function BmsTrackerButton({className='home-header-leaderboard',variant='header'}:{className?:string;variant?:'header'|'landing'}){
 const navigate=useNavigate();
 const prepare=()=>{void import('../pages/BmsTracker').catch(()=>undefined);};
 return <button type="button" className={className} data-bms-tracker-entry={variant} aria-label="BMS Interest Tracker" title="BMS Interest" onPointerEnter={prepare} onFocus={prepare} onClick={()=>navigate('/bms-tracker')}><Flame aria-hidden="true"/></button>;
}
