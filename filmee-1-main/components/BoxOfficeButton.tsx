import React from 'react';
import {Banknote} from 'lucide-react';
import {useNavigate} from 'react-router-dom';
export function BoxOfficeButton() {
 const navigate=useNavigate();
 return <button type="button" className="home-header-experience" data-home-tour-anchor="box-office" aria-label="Box Office" title="Box Office" onClick={()=>navigate('/box-office')}><Banknote aria-hidden="true"/></button>;
}
