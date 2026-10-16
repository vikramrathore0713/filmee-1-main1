import {beforeEach,describe,it,expect,vi} from 'vitest';
const mocks=vi.hoisted(()=>({start:vi.fn(),read:vi.fn(),db:{}}));
vi.mock('../server/box-office/manual-refresh.js',()=>({manualCollections:mocks.start,readManualCollections:mocks.read}));
vi.mock('../server/box-office/store.js',()=>({database:()=>mocks.db}));
import handler from '../api/box-office.js';
const response=()=>({setHeader:vi.fn(),status:vi.fn().mockReturnThis(),json:vi.fn()});
beforeEach(()=>vi.clearAllMocks());
describe('manual collections HTTP boundary',()=>{
 it('permits a public explicit refresh for All releases, without opening private import access',async()=>{
  mocks.start.mockResolvedValue({status:'refreshed',retryAfter:120});const res=response();
  await handler({method:'POST',query:{language:'All',refresh:'1'},headers:{}},res);
  expect(res.status).toHaveBeenCalledWith(200);expect(mocks.start).toHaveBeenCalledWith(mocks.db,{language:'All'},expect.objectContaining({keepAlive:expect.any(Function)}));
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control','no-store');expect(res.setHeader).toHaveBeenCalledWith('Retry-After','120');
 });
 it('polls existing state without starting source work',async()=>{
  mocks.read.mockResolvedValue({status:'running',retryAfter:30});const res=response();await handler({method:'GET',query:{language:'Tamil',refresh:'1',movie:'sacnilk-9463'}},res);
  expect(res.status).toHaveBeenCalledWith(202);expect(mocks.read).toHaveBeenCalledWith(mocks.db,{language:'Tamil',movie:'sacnilk-9463'});expect(mocks.start).not.toHaveBeenCalled();
 });
 it.each([{query:{language:'All',refresh:'1',url:'https://example.com'}},{query:{language:'All',refresh:'1',mode:'import'}},{query:{language:'All',refresh:'1',batch:'0'}},{query:{language:'All',refresh:'1',movie:'../private'}},{query:{language:'All',refresh:'1'},body:{records:[]}}])('rejects caller-selected source/producer parameters: %o',async request=>{
  const res=response();await handler({method:'POST',...request},res);expect(res.status).toHaveBeenCalledWith(400);expect(mocks.start).not.toHaveBeenCalled();
 });
 it('keeps failed results and unsupported verbs explicit',async()=>{
  mocks.start.mockResolvedValue({status:'failed',retryAfter:30});const res=response();await handler({method:'POST',query:{language:'Hindi',refresh:'1'}},res);expect(res.status).toHaveBeenCalledWith(503);
  const bad=response();await handler({method:'DELETE',query:{language:'All',refresh:'1'}},bad);expect(bad.status).toHaveBeenCalledWith(405);
 });
});
