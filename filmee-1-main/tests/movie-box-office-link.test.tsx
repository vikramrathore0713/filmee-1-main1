import React from 'react';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,it,expect,vi} from 'vitest';
import capture from '../server/box-office/boxoffy-snapshot.json';
import {MovieBoxOfficeLink} from '../components/movie-details/MovieBoxOfficeLink';
import {boxOfficePath} from '../utils/boxOfficeIds.js';
const mocks=vi.hoisted(()=>({movies:null as any,read:vi.fn()}));
vi.mock('../hooks/useBoxOffice',()=>({useBoxOffice:(...args:any[])=>{mocks.read(...args);return {movies:mocks.movies};}}));
// KING has a second India subscription. It must stay disabled for these films.
function expectReads(source:string,enabled:boolean){
 expect(mocks.read.mock.calls.slice(-2)).toEqual([['Hindi',source,enabled],['Advance','india-king-1145110',false]]);
}
beforeEach(()=>{vi.clearAllMocks();vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(Date.parse(capture.overseasAdvance.fetchedAt)+60000));mocks.movies=[structuredClone(capture)];vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({sourceId:capture.source.id}))));});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
it('shows the prepared worldwide advance total to guests and opens the existing collection report',async()=>{
 const navigate=vi.fn();render(<MovieBoxOfficeLink navigate={navigate} movieId="656908"/>);
 const button=await screen.findByRole('button',{name:/Box Office.*\$738k worldwide advance/});
 expect(button).toHaveTextContent('Estimated');fireEvent.click(button);expect(navigate).toHaveBeenCalledWith(boxOfficePath(capture.source.id));
 expectReads(capture.source.id,true);expect(fetch).toHaveBeenCalledTimes(1);
});
it('keeps other films on their existing Box Office entry without extra detail reads',async()=>{
 render(<MovieBoxOfficeLink navigate={vi.fn()} movieId="42"/>);await screen.findByRole('button',{name:/Box Office/});
 expectReads(capture.source.id,false);
 expect(screen.queryByText(/worldwide advance/)).toBeNull();
});
it('does not display the advance total after release',async()=>{
 mocks.movies[0].source.releaseDate='2026-01-01';mocks.movies[0].source.advanceOnly=false;
 render(<MovieBoxOfficeLink navigate={vi.fn()} movieId="656908"/>);await screen.findByRole('button',{name:/Box Office/});expect(screen.queryByText(/worldwide advance/)).toBeNull();
});
it('cannot paint an old movie total during a route switch or accept a late match',async()=>{
 let resolve!:(response:Response)=>void;
 vi.mocked(fetch).mockImplementationOnce(()=>new Promise<Response>(done=>resolve=done)).mockResolvedValueOnce(new Response(JSON.stringify({sourceId:'another-film'})));
 const {rerender}=render(<MovieBoxOfficeLink navigate={vi.fn()} movieId="656908"/>);
 rerender(<MovieBoxOfficeLink navigate={vi.fn()} movieId="99"/>);
 await screen.findByRole('button',{name:/Box Office/});resolve(new Response(JSON.stringify({sourceId:capture.source.id})));
 await waitFor(()=>expectReads('another-film',false));expect(screen.queryByText(/worldwide advance/)).toBeNull();
});
