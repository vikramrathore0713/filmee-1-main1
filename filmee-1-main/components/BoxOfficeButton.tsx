import React from 'react';
import {DollarSign} from 'lucide-react';
import {useNavigate} from 'react-router-dom';
export function BoxOfficeButton() {
 const navigate=useNavigate();
 return <button type="button" className="home-header-experience" data-home-tour-anchor="box-office" aria-label="Box Office" title="Box Office" onClick={()=>navigate('/box-office')}><DollarSign aria-hidden="true"/></button>;
}
