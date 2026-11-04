import {parse} from 'acorn';

// Recognize the source's declared default-view price algorithm, never execute it.
// A different algorithm must be reviewed rather than silently used on partial data.
const contracts=parse(`
function blendedATP(){
 let n=0,v=0;
 for(const m of DATA.metros) for(const [k,o] of Object.entries(m.byFmt||{})){
  const p=ATP_FMT[k]; if(!p) continue;
  n+=o.sold; v+=o.sold*p;
 }
 return n ? v/n : 19;
}
function atpNow(){
 const a=activeDim();
 if(a && a.key==='fmt' && ATP_FMT[a.val]) return ATP_FMT[a.val];
 if(a && a.key==='date') return a.val===PREM_DATE ? ATP_PREV : restATP();
 return blendedATP();
}
`,{ecmaVersion:'latest'}).body;
const canonical=node=>JSON.stringify(node,(key,value)=>['start','end','raw'].includes(key)?undefined:value);
const expected=contracts.map(canonical);
const expressions=parse('const atp=atpNow(),usSold=sold,usUsd=Math.round(usSold*atp);',{ecmaVersion:'latest'}).body[0].declarations;
export function declaredPartialMapPricing(functions,worldDeclarations){
 return contracts.every((fn,index)=>functions.get(fn.id.name)?.length===1&&canonical(functions.get(fn.id.name)[0])===expected[index])
  && expressions.every(def=>{const matches=worldDeclarations.filter(node=>node.id?.name===def.id.name);return matches.length===1&&canonical(matches[0].init)===canonical(def.init);});
}
