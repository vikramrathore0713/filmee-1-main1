import React from 'react';
import {DollarSign} from 'lucide-react';
import {useNavigate} from 'react-router-dom';
export function BoxOfficeButton() {
 const navigate=useNavigate();
 const prepare=()=>{void import('../pages/BoxOffice').catch(()=>undefined);};
 return <button type="button" className="home-header-experience" data-home-tour-anchor="box-office" aria-label="Box Office" title="Box Office" onPointerEnter={prepare} onFocus={prepare} onClick={()=>navigate('/box-office')}><DollarSign aria-hidden="true"/></button>;
}
