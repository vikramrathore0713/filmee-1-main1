import {TrendingUp} from 'lucide-react';
import {useNavigate} from 'react-router-dom';
export function BmsTrackerButton({className='home-header-leaderboard'}:{className?:string}){
 const navigate=useNavigate();
 const prepare=()=>{void import('../pages/BmsTracker').catch(()=>undefined);};
 return <button type="button" className={className} data-bms-tracker-entry aria-label="BMS Interest Tracker" title="BMS Interest" onPointerEnter={prepare} onFocus={prepare} onClick={()=>navigate('/bms-tracker')}><TrendingUp aria-hidden="true"/></button>;
}
