import {afterEach,expect,it,vi} from 'vitest';
import {bmsShareGain,bmsTrackerShareUrl} from '../utils/bmsTrackerShareCard';
import {sharePreparedImage} from '../utils/imageShareActions';
const file=new File(['png'],'filmee-bms.png',{type:'image/png'});
const options={save:false,title:'BMS Interest · Filmee',text:'Check the rankings',url:bmsTrackerShareUrl('weekly')};
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
it('uses the production public link for every ranking and preserves zero versus missing gains',()=>{
 expect(bmsTrackerShareUrl('daily')).toBe('https://www.filmeeweb.com/bms-tracker');expect(bmsTrackerShareUrl('weekly')).toBe('https://www.filmeeweb.com/bms-tracker?sort=weekly');expect(bmsTrackerShareUrl('total')).toBe('https://www.filmeeweb.com/bms-tracker?sort=total');
 expect(bmsShareGain(null)).toBe('—');expect(bmsShareGain(0)).toBe('+0');expect(bmsShareGain(11000)).toBe('+11,000');expect(bmsShareGain(-1000)).toBe('−1,000');
});
it('invokes native sharing immediately with the already prepared file, text and public link',async()=>{
 const share=vi.fn(async()=>{});vi.stubGlobal('navigator',{share,canShare:()=>true,userAgent:'iPhone',platform:'iPhone',maxTouchPoints:1});const action=sharePreparedImage(file,options);
 expect(share).toHaveBeenCalledWith({files:[file],title:options.title,text:options.text,url:options.url});expect(await action).toBe('share-sheet');
});
it('shares file-only when mixed payloads are unsupported',async()=>{
 const share=vi.fn(async()=>{});vi.stubGlobal('navigator',{share,canShare:(payload:any)=>!payload.url,userAgent:'Android',platform:'Linux',maxTouchPoints:1});await sharePreparedImage(file,options);expect(share).toHaveBeenCalledWith({files:[file],title:options.title});
});
it('uses iPhone Save Image through a file-only native sheet',async()=>{
 const share=vi.fn(async()=>{});vi.stubGlobal('navigator',{share,canShare:()=>true,userAgent:'iPhone',platform:'iPhone',maxTouchPoints:1});expect(await sharePreparedImage(file,{...options,save:true})).toBe('save-sheet');expect(share).toHaveBeenCalledWith({files:[file],title:options.title});
});
it('downloads through the existing Blob/anchor flow on desktops without file sharing',async()=>{
 vi.useFakeTimers();vi.stubGlobal('navigator',{userAgent:'Desktop',platform:'Linux',maxTouchPoints:0});vi.stubGlobal('URL',Object.assign(URL,{createObjectURL:vi.fn(()=> 'blob:bms'),revokeObjectURL:vi.fn()}));const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 expect(await sharePreparedImage(file,options)).toBe('downloaded');expect(click).toHaveBeenCalledOnce();expect(URL.createObjectURL).toHaveBeenCalledWith(file);vi.advanceTimersByTime(30000);expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:bms');
});
it('propagates cancellation and native errors without silently claiming success',async()=>{
 const error=new DOMException('cancelled','AbortError');vi.stubGlobal('navigator',{share:async()=>{throw error;},canShare:()=>true});await expect(sharePreparedImage(file,options)).rejects.toBe(error);
});
it('falls back to PNG download when older Safari exposes share but rejects file payloads',async()=>{
 vi.useFakeTimers();vi.stubGlobal('navigator',{share:async()=>{throw new TypeError('Files unsupported');},userAgent:'iPhone',platform:'iPhone',maxTouchPoints:1});vi.stubGlobal('URL',Object.assign(URL,{createObjectURL:vi.fn(()=> 'blob:bms'),revokeObjectURL:vi.fn()}));const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 expect(await sharePreparedImage(file,options)).toBe('downloaded');expect(click).toHaveBeenCalledOnce();
});
