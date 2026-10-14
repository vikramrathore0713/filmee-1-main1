import {useEffect,useRef,useState} from 'react';
import {Check,Copy,Download,Loader2,Send,X} from 'lucide-react';
import {Button,Modal,ModalContent} from './ui';
import {BMS_SHARE_LABELS,BMS_SHARE_TEXT,bmsTrackerShareUrl,prepareBmsTrackerShareImage,type BmsShareSnapshot,type PreparedBmsShareImage} from '../utils/bmsTrackerShareCard';
import {isAppleMobileDevice,sharePreparedImage} from '../utils/imageShareActions';
import '../src/styles/review-share.css';

export function BmsTrackerShareSheet({snapshot,onClose}:{snapshot:BmsShareSnapshot;onClose:()=>void}){
 const [prepared,setPrepared]=useState<{source:BmsShareSnapshot;image:PreparedBmsShareImage;url:string}|null>(null);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[working,setWorking]=useState(false),[retry,setRetry]=useState(0);
 const actionLock=useRef(false),generation=useRef(0),previewUrl=useRef('');
 const preview=(file:File)=>{if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);return previewUrl.current=URL.createObjectURL(file);};
 const current=prepared?.source===snapshot?prepared:null,link=bmsTrackerShareUrl(snapshot.sort);
 useEffect(()=>{
  const version=++generation.current;let active=true;setPrepared(null);setError('');setNotice('');setWorking(false);
  void prepareBmsTrackerShareImage(snapshot).then(image=>{if(!active)return;setPrepared({source:snapshot,image,url:preview(image.exportFile())});})
   .catch(e=>{if(active)setError(e instanceof Error?e.message:'The tracker image could not be created. Try again.');});
  return()=>{active=false;if(generation.current===version)generation.current++;if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);previewUrl.current='';};
 },[snapshot,retry]);
 const imageAction=async(save:boolean)=>{
  if(!current || actionLock.current)return;actionLock.current=true;const version=generation.current;setWorking(true);setError('');setNotice('');
  try{
   const file=current.image.exportFile();setPrepared({...current,url:preview(file)});
   const outcome=await sharePreparedImage(file,{save,title:'BMS Interest · Filmee',text:BMS_SHARE_TEXT,url:link});
   if(generation.current===version)setNotice(outcome==='downloaded'?'PNG downloaded. Attach it to your post and copy the tracker link.':outcome==='save-sheet'?'Image sent to the share sheet. Choose Save Image to keep it in Photos.':'Image sent to the share sheet. Copy the link separately if your chosen app needs it.');
  }catch(e){if(generation.current===version && (e as Error)?.name!=='AbortError')setError('Sharing could not open. Use Download PNG to save the image and Copy link for the tracker.');}
  finally{actionLock.current=false;if(generation.current===version)setWorking(false);}
 };
 const copy=async()=>{try{await navigator.clipboard.writeText(link);setNotice('Tracker link copied.');if(current)setError('');}catch{setError('Select the tracker address below to copy it.');}};
 return <Modal isOpen onClose={onClose} ariaLabel="Share BMS tracker" className="review-share-dialog w-full max-w-xl">
  <ModalContent className="review-share-sheet flex w-full flex-col overflow-hidden rounded-[1.75rem] border border-border/70 bg-card shadow-[0_24px_80px_rgba(0,0,0,0.3)]">
   <header className="flex shrink-0 items-center justify-between border-b border-border/65 px-4 pb-3 pt-4 sm:px-5">
    <div><span className="section-eyebrow">FILMEE studio</span><h2 className="mt-1.5 text-lg font-extrabold tracking-[-0.03em] text-foreground">Share BMS Interest</h2></div>
    <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close tracker share" className="h-11 w-11 rounded-full border-transparent bg-transparent shadow-none"><X className="h-5 w-5" aria-hidden="true"/></Button>
   </header>
   <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5" data-modal-scroll>
    <div className="review-share-preview relative mx-auto aspect-square w-full max-w-[22rem] overflow-hidden rounded-[1.35rem] border border-border bg-background" role="region" aria-label="BMS tracker share image preview">
     {current?<img src={current.url} alt="Filmee BMS Interest infographic" className="h-full w-full object-contain"/>:<div className="flex h-full items-center justify-center text-muted-foreground">{error?<Button variant="outline" onClick={()=>setRetry(n=>n+1)}>Retry image</Button>:<Loader2 className="h-6 w-6 animate-spin motion-reduce:animate-none" aria-label="Preparing tracker image"/>}</div>}
    </div>
    <p className="mt-3 text-center text-xs text-muted-foreground">{BMS_SHARE_LABELS[snapshot.sort]} · 1080 × 1080 PNG</p>
    {notice && <p role="status" className="mt-2 text-center text-xs text-foreground">{notice}</p>}
    {error && <p role="alert" className="mt-2 text-center text-xs text-destructive">{error}</p>}
   </div>
   <footer className="shrink-0 border-t border-border/65 bg-card px-4 pb-3 pt-3 sm:px-5 sm:pb-4">
    <div className="grid grid-cols-2 gap-2">
     <Button onClick={()=>void imageAction(false)} disabled={!current || working} className="min-h-12 gap-2 rounded-xl">{working?<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true"/>:<Send className="h-4 w-4" aria-hidden="true"/>}{current?'Share image':'Preparing image'}</Button>
     <Button variant="outline" onClick={()=>void imageAction(true)} disabled={!current || working} className="min-h-12 gap-2 rounded-xl"><Download className="h-4 w-4" aria-hidden="true"/>Download PNG</Button>
    </div>
    <button type="button" onClick={()=>void copy()} className="pressable mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-xs font-extrabold text-muted-foreground hover:bg-muted/55 hover:text-foreground">{notice==='Tracker link copied.'?<Check className="h-4 w-4" aria-hidden="true"/>:<Copy className="h-4 w-4" aria-hidden="true"/>}Copy link</button>
    <p className="break-all select-all text-center text-[10px] text-muted-foreground">{link}</p>
    <p className="mt-2 text-center text-[11px] leading-5 text-muted-foreground">Some apps share only the image. Copy the tracker link separately when needed.{isAppleMobileDevice()?' To save in Photos, choose Save Image in the share sheet.':''}</p>
   </footer>
  </ModalContent>
 </Modal>;
}
