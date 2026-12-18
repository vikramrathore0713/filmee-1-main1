import React from 'react';
import {render,screen,fireEvent,waitFor,act} from '@testing-library/react';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import {it,expect,vi,afterEach} from 'vitest';
import {PersonalTracker} from '../components/PersonalTracker';
import {observe} from '../utils/personalTracker';
import {clearPersonal,personalDestination,restoreFilters} from '../utils/personalIntent';
import {visit,inactivityMs} from '../shared/personalVisit.js';

const session=vi.hoisted(()=>({user:null as any,loading:false}));
vi.mock('../components/AuthProvider',()=>({useAuth:()=>session}));
vi.mock('../src/firebase',()=>({auth:{currentUser:{uid:'account',metadata:{creationTime:new Date().toUTCString()},getIdToken:async()=>'test-token'}},loadAnalytics:async()=>null}));
const snapshot=(id:string)=>({
  slot:JSON.stringify([id,'advance','india','all','opening',false]),scope:'source',at:Date.now()-1000,
  proof:'signed-'+id,values:[7,1300,40],currency:'INR',
});
function widget(s,stale=false){
  const movie:any={stale,source:{id:JSON.parse(s.slot)[0],verifiedTitle:'KING'},personalReports:[s]};
  return <MemoryRouter><Routes><Route path="/" element={<PersonalTracker movie={movie} kind="advance" period="opening" values={s.values}/>}/><Route path="/login" element={<p>Login form</p>}/></Routes></MemoryRouter>;
}
afterEach(()=>{session.user=null;clearPersonal();vi.restoreAllMocks();vi.unstubAllGlobals();localStorage.clear();});
it('keeps first-time numbers locked, even with blocked storage and rapid rerenders',async()=>{
  vi.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw Error('blocked');});
  vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('blocked');});
  const s=snapshot('private'),page=render(widget(s));
  await screen.findByText('Start Personal Tracking');
  page.rerender(widget({...s,proof:'new',values:[8,1600,40]}));
  await screen.findByText('Start Personal Tracking');
  expect(screen.getAllByLabelText('Locked')).toHaveLength(3);
  expect(screen.queryByText(/have grown/)).toBeNull();
});
it('returns to the requested report after signup, transfers once and shows verified corrections',async()=>{
  window.history.replaceState({},'','/box-office/king?language=Advance');
  const s=snapshot('king');
  const old=visit(null,{...s,values:[5,1400,40],proof:'old'},Date.now()-2*inactivityMs);
  localStorage.setItem('filmee:visit:v1:'+s.slot,JSON.stringify(old));
  const page=render(widget(s));
  fireEvent.click(await screen.findByText('Unlock My Growth Report'));
  expect(screen.getByText('Login form')).toBeVisible();
  expect(personalDestination()).toBe('/box-office/king?language=Advance');
  expect(restoreFilters('king','advance').period).toBe('opening');
  page.unmount();
  session.user={id:'account'};
  const fetchMock=vi.fn(async(_,options)=>{
    const {current,anonymous}=JSON.parse(options.body);
    expect(anonymous.previous.values[0]).toBe(5);
    return {ok:true,json:async()=>({visit:visit(anonymous,current,Date.now())})};
  });
  vi.stubGlobal('fetch',fetchMock);
  render(widget(s));
  expect(await screen.findByText('+₹2 cr')).toBeVisible();
  expect(screen.getByText('−100')).toHaveAttribute('data-change','down');
  expect(screen.getByText('0')).toHaveAttribute('data-change','');
  expect(screen.getByText('+40%')).toBeVisible();
  expect(personalDestination()).toBeUndefined();
  expect(localStorage.getItem('filmee:visit:v1:'+s.slot)).toBeNull();
  await observe(s,'account');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it('suppresses stale reports and defers network errors without blocking public details',async()=>{
  session.user={id:'account'};
  const s=snapshot('slow');
  let release;
  const mock=vi.fn(()=>new Promise(resolve=>{release=resolve;}));
  vi.stubGlobal('fetch',mock);
  const page=render(<><p>Public totals</p>{widget(s,true)}</>);
  expect(mock).not.toHaveBeenCalled();
  page.rerender(<><p>Public totals</p>{widget(s)}</>);
  await waitFor(()=>expect(mock).toHaveBeenCalledOnce());
  expect(screen.getByText('Public totals')).toBeVisible();
  await act(async()=>release({ok:false}));
  expect(screen.getByText(/couldn’t sync/)).toBeVisible();
});
it('avoids a growth claim for unchanged reports and handles a changed source',async()=>{
  const s=snapshot('neutral');
  localStorage.setItem('filmee:visit:v1:'+s.slot,JSON.stringify(visit(null,s,Date.now()-inactivityMs)));
  const page=render(widget(s));
  expect(await screen.findByText(/No change/)).toBeVisible();
  page.rerender(widget({...s,scope:'new',proof:'new'}));
  expect(await screen.findByText(/Tracking restarted/)).toBeVisible();
});
it('keeps signup accessible during a delay without saving a stale baseline',async()=>{
  const s=snapshot('delayed');
  render(widget(s,true));
  expect(await screen.findByText('Start Personal Tracking')).toBeVisible();
  expect(localStorage.getItem('filmee:visit:v1:'+s.slot)).toBeNull();
});
