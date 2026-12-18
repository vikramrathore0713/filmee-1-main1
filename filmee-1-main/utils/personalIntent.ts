import {readSessionStorage,writeSessionStorage,removeSessionStorage} from './browserStorage';

const key='filmee:personal-return:v1';
type Intent={path:string;slot:string;time:number;variant:string};
let pending:Intent|null=null;
export function beginPersonal(slot:string,variant:string){
  pending={path:location.pathname+location.search+location.hash,slot,time:Date.now(),variant};
  writeSessionStorage(key,JSON.stringify(pending));
}
export function personalIntent():Intent|null{
  try{
    const value=pending||JSON.parse(readSessionStorage(key)||'null');
    if(value && /^\/box-office\/[\w-]+(?:[?#].*)?$/.test(value.path) &&
       Date.now()-value.time<3600000 && ['start','unlock'].includes(value.variant) &&
       Array.isArray(JSON.parse(value.slot))){
      const fields=JSON.parse(value.slot);
      if(fields.length===6&&fields.slice(0,5).every((f:unknown)=>typeof f==='string')&&
        typeof fields[5]==='boolean')return value;
    }
  }catch{/* Optional session storage. */}
  return null;
}
export function personalDestination(){return personalIntent()?.path;}
export function restoreFilters(movie:string,kind:string){
  const intent=personalIntent();
  if(intent?.path!==location.pathname+location.search+location.hash)return;
  const [id,type,market,language,period,excluded]=JSON.parse(intent.slot);
  if(id===movie&&type===kind)return {market,language,period,excluded};
}
export function clearPersonal(){pending=null;removeSessionStorage(key);}
