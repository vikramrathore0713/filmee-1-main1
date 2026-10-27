import {parse} from 'acorn';

const valid=ok=>{if(!ok)throw new Error('Daily collection chart schema changed');};
export const collectionDay=(releaseDate,day)=>new Date(Date.parse(`${releaseDate}T12:00:00Z`)+(day-1)*86400000).toISOString().slice(0,10);
// Strip only binary floating-point noise, retaining meaningful source precision.
const money=value=>Number(value.toFixed(8));

/** The public, film-wide trend is independent of sparse language cards. Only
 * literal arrays are projected; no source functions or expressions are run. */
export function readDailyTrend($,releaseDate,records){
 const canvases=$('canvas#daywiseNetChart');
 if(!canvases.length)return [];
 valid(canvases.length===1);
 const section=canvases.closest('section');
 valid(/Daywise Collection Trend/i.test(section.find('h2').first().text())&&!/Version\s*-\s*Daily/i.test(section.find('h2').first().text()));
 const found=[];
 for(const script of section.find('script:not([src])').toArray()){
  const code=$(script).text();if(!code.includes('netData'))continue;
  const visit=node=>{
   if(!node||typeof node!=='object')return;
   if(node.type==='FunctionDeclaration'&&node.id?.name==='initDaywiseNetChart'){
    const values={};
    for(const statement of node.body.body)if(statement.type==='VariableDeclaration')for(const declaration of statement.declarations){
     const name=declaration.id?.name;if(!['labels','netData','grossData'].includes(name))continue;
     valid(!Object.hasOwn(values,name)&&declaration.init?.type==='ArrayExpression');
     values[name]=declaration.init.elements.map(item=>{valid(item?.type==='Literal');return item.value;});
    }
    found.push(values);return;
   }
   for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);
  };visit(parse(code,{ecmaVersion:'latest'}));
 }
 valid(found.length===1);
 const {labels,netData,grossData}=found[0];
 valid(Array.isArray(labels)&&labels.length<=1500&&netData?.length===labels.length&&(grossData===undefined||grossData.length===labels.length));
 let previous=-1;
 return labels.map((label,index)=>{
  const match=typeof label==='string'&&label.match(/^Day (\d+)$/);valid(match);
  const day=Number(match[1]);valid(Number.isSafeInteger(day)&&day>=0&&day<=1500&&day>previous);previous=day;
  const date=collectionDay(releaseDate,day);
  valid(records.filter(row=>row.scope==='daily'&&row.releaseDay===day).every(row=>row.collectionDate===date));
  const net=netData[index],gross=grossData?.[index];
  valid(typeof net==='number'&&Number.isFinite(net)&&net>=0&&(gross==null||typeof gross==='number'&&Number.isFinite(gross)&&gross>=0));
  return {day,date,net:money(net),gross:gross==null?null:money(gross)};
 });
}
