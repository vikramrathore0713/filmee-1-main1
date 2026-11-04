import {declaredPartialMapPricing} from './boxoffy-map-pricing.js';
import {isRamayanaIndia} from '../../utils/ramayanaAdvance.js';
import {latestOverseasAdvance,publishedOverseasMarketId} from '../../utils/overseasAdvance.js';
import {parse} from 'acorn';
import {load} from 'cheerio';
import {requestSource,diagnostic} from './source-request.js';
import {sourceExpressions} from './boxoffy-expressions.js';
import snapshot from './boxoffy-snapshot.json' with {type:'json'};
export const OVERSEAS_ID='overseas-ramayana-656908';
export const BOXOFFY_URL='https://www.boxoffy.com/ramayana';
const FEED='https://www.boxoffy.com/ramayana-map.json';
const integer=(n)=>Number.isSafeInteger(n)&&n>=0;
const member=(node,object,key)=>node?.type==='MemberExpression'&&!node.computed&&node.object.type==='Identifier'&&node.object.name===object&&node.property.name===key;
const zero=node=>node?.type==='Literal'&&node.value===0;
// The captured grouped European records publish their ticket count as `t`.
const numericField=(key,unit)=>typeof key==='string'&&(unit==='tickets'?/^(?:t|tickets|[a-zA-Z][a-zA-Z0-9]*Tix)$/:/^(?:usd|[a-zA-Z][a-zA-Z0-9]*Usd)$/).test(key);
function fieldPath(node){
 const keys=[];let base=node;
 while(base?.type==='MemberExpression'&&!base.computed&&base.property.type==='Identifier'){
  const key=base.property.name;if(['__proto__','prototype','constructor'].includes(key)||keys.length>=8)return null;
  keys.unshift(key);base=base.object;
 }
 return base?.type==='Identifier'&&keys.length?{root:base.name,keys}:null;
}
function requireValue(ok,code){if(!ok)throw Object.assign(new Error('Boxoffy source schema or identity changed'),code?{code}:{});}
// Stable parser locations are safe to retain; raw pages, exception messages,
// arbitrary source strings and stack traces are never part of public failures.
function parserContract(error,contract,field){
 if(!error || typeof error!=='object')error=new Error('Boxoffy source contract changed');
 if(!error.code)error.code=`parser_boxoffy_${contract}`;
 if(!error.contract)error.contract=contract;
 if(!error.field && typeof field==='string' && /^[A-Za-z][A-Za-z0-9_.]{0,100}$/.test(field))error.field=field;
 return error;
}
// TMDB's primary date can move to a US preview. Verify the source's Indian
// theatrical date independently rather than treating every regional date as equal.
function releaseMatches(date,metadata){
 return date===metadata.releaseDate || date.slice(0,4)===metadata.releaseDate?.slice(0,4)&&metadata.releaseDates?.some(country=>country.iso_3166_1==='IN'&&country.release_dates?.some(release=>[2,3].includes(release.type)&&release.release_date?.slice(0,10)===date));
}
// Project only the numeric fields referenced by the published roll-up. Support
// literal sums and declarative `this` getters without running source JavaScript.
// Units, depth, duplicate fields and cycles are checked on every dependency.
function sourceNumbers(root,fields,label='country'){
 const active=new Set();let budget=200;
 let currentField=`${label}.${fields[0]?.[0]}`;
 try{
 const property=(object,key)=>{
  requireValue(object?.type==='ObjectExpression');let found;
  for(const p of object.properties){
   requireValue(p.type==='Property'&&!p.computed);
   const name=p.key.type==='Identifier'?p.key.name:literal(p.key);
   requireValue(typeof name==='string'&&!['__proto__','constructor','prototype'].includes(name));
   if(name===key){requireValue(!found);found=p;}
  }
  return found;
 };
 const read=(path,unit)=>{
  currentField=`${label}.${path.join('.')}`;
  requireValue(--budget>0&&path.length<=8&&numericField(path.at(-1),unit));
  const id=path.join('.');requireValue(!active.has(id));active.add(id);
  let object=root;
  for(const key of path.slice(0,-1)){const p=property(object,key);requireValue(p?.kind==='init'&&!p.method&&!p.shorthand);object=p.value;}
  const p=property(object,path.at(-1));requireValue(p&&!p.method&&!p.shorthand);
  let expression=p.value;
  if(p.kind==='get'){
   const fn=p.value;
   requireValue(fn.type==='FunctionExpression'&&!fn.async&&!fn.generator&&fn.params.length===0&&fn.body.body.length===1&&fn.body.body[0].type==='ReturnStatement');
   expression=fn.body.body[0].argument;
  }else requireValue(p.kind==='init');
  const evaluate=node=>{
   requireValue(--budget>0);
   if(node?.type==='Literal'){requireValue(integer(node.value));return node.value;}
   if(node?.type==='BinaryExpression'&&node.operator==='+'){
    const value=evaluate(node.left)+evaluate(node.right);requireValue(integer(value));return value;
   }
   const parts=[];let base=node;
   while(base?.type==='MemberExpression'&&!base.computed&&base.property.type==='Identifier'){parts.unshift(base.property.name);base=base.object;}
   requireValue(p.kind==='get'&&base?.type==='ThisExpression'&&parts.length>0);
   return read([...path.slice(0,-1),...parts],unit);
  };
  const value=evaluate(expression);active.delete(id);return value;
 };
 return Object.fromEntries(fields.map(([key,unit])=>[key,read(key.split('.'),unit)]));
 }catch(error){throw parserContract(error,'country_numbers',currentField);}
}
function canadaField(node,unit){
 const parts=[];const visit=value=>{if(value?.type==='BinaryExpression'&&value.operator==='+'){visit(value.left);visit(value.right);}else parts.push(value);};visit(node);
 const count=unit==='tickets',us=count?'usSold':'usUsd',extra=count?'xTix':'xUsd';
 const extraPart=parts[1],publishedExtra=member(extraPart,'US_EXTRA',count?'tickets':'usd')||extraPart?.type==='CallExpression'&&extraPart.callee.type==='Identifier'&&extraPart.callee.name===extra&&extraPart.arguments.length===0;
 requireValue(parts.length===3&&parts[0]?.type==='Identifier'&&parts[0].name===us&&publishedExtra);
 const field=parts[2];requireValue(field?.type==='MemberExpression'&&!field.computed&&field.object.name==='CA'&&numericField(field.property.name,unit));
 return field.property.name;
}
function literal(node,bindings){
 if(node?.type==='Literal' && ['string','number','boolean'].includes(typeof node.value) || node?.type==='Literal' && node.value===null)return node.value;
 // Only the published roll-up may reference these already validated values.
 // Calls, assignment, computed access and arbitrary source execution stay forbidden.
 if(bindings&&node?.type==='Identifier'&&Object.hasOwn(bindings,node.name))return bindings[node.name];
 if(bindings&&node?.type==='MemberExpression'&&!node.computed&&node.property.type==='Identifier'){
  const object=literal(node.object,bindings);requireValue(object&&typeof object==='object'&&Object.hasOwn(object,node.property.name));return object[node.property.name];
 }
 if(bindings&&node?.type==='BinaryExpression'&&node.operator==='+'){
  const left=literal(node.left,bindings),right=literal(node.right,bindings);requireValue(integer(left)&&integer(right)&&integer(left+right));return left+right;
 }
 if(node?.type==='ArrayExpression')return node.elements.map(item=>literal(item,bindings));
 if(node?.type==='ObjectExpression')return Object.fromEntries(node.properties.map(p=>{requireValue(p.type==='Property'&&!p.computed&&p.kind==='init'&&!p.method&&!p.shorthand);const key=p.key.type==='Identifier'?p.key.name:literal(p.key);requireValue(typeof key==='string'&&!['__proto__','constructor','prototype'].includes(key));return [key,literal(p.value,bindings)];}));
 throw new Error('Boxoffy source contains a non-literal value');
}
// Read the data contract, not the source's growing presentation metadata.
// Unused text/functions are ignored, never evaluated. Dynamic object keys,
// spreads and duplicate consumed fields remain invalid because they can alter data.
const COUNTRY_SUM=Symbol('country sum'),SOURCE_TEXT=Symbol('source text');
function sourceText(node){
 const text=node?.type==='Literal'&&typeof node.value==='string'?node.value:node?.type==='BinaryExpression'&&node.operator==='+'?sourceText(node.left)+sourceText(node.right):null;
 requireValue(typeof text==='string'&&text.length<=2000);return text;
}
function countrySum(property,key){
 const fn=property.value,field=key==='anzTix'?'tickets':'usd';
 requireValue(property.kind==='get'&&fn?.type==='FunctionExpression'&&!fn.async&&!fn.generator&&fn.params.length===0&&fn.body.body.length===1&&fn.body.body[0].type==='ReturnStatement');
 const expression=fn.body.body[0].argument;
 const path=node=>node?.type==='ThisExpression'?'this':node?.type==='MemberExpression'&&!node.computed&&node.property.type==='Identifier'?`${path(node.object)}.${node.property.name}`:'';
 requireValue(expression?.type==='BinaryExpression'&&expression.operator==='+'&&path(expression.left)===`this.${field}`&&path(expression.right)===`this.nz.${field}`);
 return true; // Recognized declaration only: the getter is never executed.
}
const DATA_FIELDS={ATP_FMT:null,CA:{tickets:null,usd:null,showtimes:null,cinemas:null},US_EXTRA:{tickets:null,usd:null,byDate:null},AU:{tickets:null,aud:null,usd:null,atpAud:null,fx:null,byDate:null,nz:{tickets:null,nzd:null,usd:null,shows:null,cinemas:null,byDate:null},anzTix:COUNTRY_SUM,anzUsd:COUNTRY_SUM,ev:{tickets:null,counted:null,cinemas:null},hy:{tickets:null,counted:null,shows:null,cinemasRead:null}},UK:{tickets:null,gbp:null,usd:null,fx:null,seats:null,showsRead:null,showsTotal:null,cinemasRead:null,cinemasTotal:null,atpGbp:null,byDate:null,byDateNote:SOURCE_TEXT,cwGone:null,scGone:null,vueGone:null,othGone:null}};
function dataFields(node,shape,path='data'){
 try{
 if(shape===null)return literal(node);
 requireValue(node?.type==='ObjectExpression');const values={};
 for(const property of node.properties){
  requireValue(property.type==='Property'&&!property.computed);
  const key=property.key.type==='Identifier'?property.key.name:literal(property.key);
  requireValue(typeof key==='string'&&!['__proto__','constructor','prototype'].includes(key));
  const chain=shape===DATA_FIELDS.UK&&/^[a-z][a-zA-Z]*Gone$/.test(key);
  if(!Object.hasOwn(shape,key)&&!chain)continue;
  if(shape[key]===COUNTRY_SUM){requireValue(!Object.hasOwn(values,key));values[key]=countrySum(property,key);continue;}
  requireValue(property.kind==='init'&&!property.method&&!property.shorthand&&!Object.hasOwn(values,key));
  values[key]=shape[key]===SOURCE_TEXT?sourceText(property.value):dataFields(property.value,chain?null:shape[key],`${path}.${key}`);
 }
 return values;
 }catch(error){throw parserContract(error,'data_field',path);}
}
function worldNodes(node){
 requireValue(node?.type==='ObjectExpression');const found={};
 for(const p of node.properties){
  requireValue(p.type==='Property'&&!p.computed);
  const key=p.key.type==='Identifier'?p.key.name:literal(p.key);
  if(!['tix','usd','rows'].includes(key))continue;
  requireValue(p.kind==='init'&&!p.method&&!p.shorthand&&!Object.hasOwn(found,key));found[key]=p.value;
 }
 requireValue(found.tix&&found.usd&&found.rows?.type==='ArrayExpression'&&found.rows.elements.length>=4&&found.rows.elements.length<=250);
 found.rows=found.rows.elements.map(row=>{requireValue(row?.type==='ArrayExpression'&&row.elements.length>=3);return row.elements.slice(0,3);});
 return found;
}
function constants(html,priceLabels,data){
 const $=load(html),found={},countryNodes=new Map(),northAmerica={},declarations=new Map(),functions=new Map();let canadaNode,worldDeclarations=[];
 let contract='script_constants',field;
 try{
 const add=(map,key,node)=>map.set(key,[...(map.get(key)||[]),node]);
 const shapes={...DATA_FIELDS,ATP_FMT:Object.fromEntries(priceLabels.map(label=>[label,null]))};
 for(const script of $('script:not([src])').toArray()){
  const type=$(script).attr('type');if(type&&!['text/javascript','application/javascript','module'].includes(type))continue;
  const code=$(script).text();if(!code.includes('US_EXTRA')&&!/\b(?:const|let|var)\s+[A-Z]{2,3}\s*=/.test(code)&&!/\bfunction\s+[A-Za-z_$]/.test(code))continue;
  for(const statement of parse(code,{ecmaVersion:'latest'}).body){
   if(statement.type==='VariableDeclaration')for(const declaration of statement.declarations){
    add(declarations,declaration.id.name,declaration.init);
    if(Object.hasOwn(shapes,declaration.id.name)){field=declaration.id.name;requireValue(!Object.hasOwn(found,declaration.id.name));found[declaration.id.name]=dataFields(declaration.init,shapes[declaration.id.name],declaration.id.name);if(declaration.id.name==='CA')canadaNode=declaration.init;}
    else if(/^[A-Z]{2,3}$/.test(declaration.id.name || '')){const rows=countryNodes.get(declaration.id.name)||[];rows.push(declaration.init);countryNodes.set(declaration.id.name,rows);}
   }
   if(statement.type==='FunctionDeclaration'){
    add(functions,statement.id.name,statement);
    const declarations=[];
    const collect=node=>{if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator')declarations.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(collect);else if(value&&typeof value==='object')collect(value);};collect(statement.body);
    if(!declarations.some(node=>node.id?.name==='WT'))continue;
    worldDeclarations=declarations;
    for(const node of declarations){
     if(node.id?.name==='WT'){requireValue(!found.worldwideExpression);found.worldwideExpression=node.init;}
     if(['naTix','naUsd'].includes(node.id?.name)){requireValue(!northAmerica[node.id.name]);northAmerica[node.id.name]=node.init;}
    }
   }
  }
 }
 found.partialMapPricing=declaredPartialMapPricing(functions,worldDeclarations);
 const expression=node=>sourceExpressions(declarations,functions,{MAP_HAS_78:data.dates.includes('2026-11-07')})(node);
 const reference=(object,key)=>({type:'MemberExpression',computed:false,object:{type:'Identifier',name:object},property:{type:'Identifier',name:key}});
 const call=name=>({type:'CallExpression',callee:{type:'Identifier',name},arguments:[]});
 if(declarations.has('US_IND')){
  contract='us_supplement';field='US_IND';
  found.independent={tickets:expression(reference('US_IND','tickets')),usd:expression(reference('US_IND','usd'))};
  requireValue(integer(found.independent.tickets)&&integer(found.independent.usd));
  // Reconcile the source's date-aware supplement, including independently
  // measured cinemas not contained in the map's dated/format breakdowns.
  requireValue(expression(call('xTix'))===found.US_EXTRA.tickets+found.independent.tickets&&expression(call('xUsd'))===found.US_EXTRA.usd+found.independent.usd);
 }
 if(declarations.has('EST')){
  contract='chain_estimates';field='EST';
  const rows=worldNodes(found.worldwideExpression).rows;
  const estimate=(label,currency,market,price,baseTickets,baseUsd)=>{
   const matching=rows.filter(row=>literal(row[0])===label);requireValue(matching.length===1);
   const row=matching[0],tickets=expression(row[1])-baseTickets,usd=expression(row[2])-baseUsd;
   const rate=expression(reference(market,price)),fx=expression(reference(market,'fx'));
   requireValue(integer(tickets)&&rate>0&&rate<200&&fx>0&&fx<10);
   requireValue(usd===Math.round(tickets*rate*fx));
   // Chain names and pure helper names may change. The published row and its
   // declared price/FX must still reconcile, without a chain-name allowlist.
   const names=new Set();const scan=node=>{
    if(!node||typeof node!=='object')return;
    if(node.type==='MemberExpression'&&!node.computed&&node.object?.object?.name==='EST'&&node.object.property?.name)names.add(node.object.property.name);
    for(const value of Object.values(node))if(Array.isArray(value))value.forEach(scan);else if(value&&typeof value==='object')scan(value);
   };scan(row[1]);
   const name=[...names].map(value=>value[0].toUpperCase()+value.slice(1)).join(' + ') || 'additional-chain';
   return {tickets,local:Math.round(tickets*rate),usd,currency,name};
  };
  found.estimates={uk:estimate('United Kingdom','GBP','UK','atpGbp',found.UK.tickets,found.UK.usd),au:estimate('Australia & NZ','AUD','AU','atpAud',found.AU.tickets+found.AU.nz.tickets,found.AU.usd+found.AU.nz.usd)};
 }
 found.expression=(node,bindings)=>sourceExpressions(declarations,functions,bindings)(node);
 // A provider may group new markets under one object instead of declaring a
 // global variable per country. Project only the row's two explicit fields;
 // both units must come from the same complete object path.
 found.nestedCountry=(ticket,money)=>{
  const t=fieldPath(ticket),u=fieldPath(money);
  requireValue(t&&u&&t.keys.length>=2&&t.root===u.root&&numericField(t.keys.at(-1),'tickets')&&numericField(u.keys.at(-1),'usd'));
  const prefix=t.keys.slice(0,-1);requireValue(JSON.stringify(prefix)===JSON.stringify(u.keys.slice(0,-1)));
  const nodes=declarations.get(t.root);requireValue(nodes?.length===1);
  const ticketField=t.keys.join('.'),usdField=u.keys.join('.');
  const values=sourceNumbers(nodes[0],[[ticketField,'tickets'],[usdField,'usd']],t.root);
  return {reference:[t.root,...prefix].join('.'),tickets:values[ticketField],usd:values[usdField]};
 };
 // Normalize declarative accessors before checking a country's field/units.
 // The numeric reader already accepts these wrappers. Unwrapping them here
 // prevents a valid reference from being mistaken for an unrelated scalar.
 // Never evaluate source functions or manufacture a missing value via || 0.
 found.countryCell=node=>{
  const active=new Set();let budget=100;
  const read=(value,depth=0)=>{
   requireValue(--budget>0&&depth<20&&value);
   if(value.type==='LogicalExpression'&&value.operator==='||'&&zero(value.right))return read(value.left,depth+1);
   let key,next;
   if(value.type==='Identifier'){
    const nodes=declarations.get(value.name);if(!nodes)return value;requireValue(nodes.length===1);key=`value:${value.name}`;next=nodes[0];
   }else if(value.type==='CallExpression'&&value.callee.type==='Identifier'&&value.arguments.length===0){
    const nodes=functions.get(value.callee.name);requireValue(nodes?.length===1);const fn=nodes[0];
    requireValue(!fn.async&&!fn.generator&&fn.params.length===0&&fn.body.body.length===1&&fn.body.body[0].type==='ReturnStatement');
    key=`function:${value.callee.name}`;next=fn.body.body[0].argument;
   }else return value;
   requireValue(!active.has(key));active.add(key);
   try{return read(next,depth+1);}finally{active.delete(key);}
  };return read(node);
 };
 // Additional rows may publish numbers directly or through scalar constants.
 // Reject aliases into another country's objects: those retain their stricter
 // unit/market checks below. No source statements or functions are executed.
 found.tableScalar=node=>{
  const visiting=new Set();let budget=200;
  const read=(value,depth=0)=>{
   if(--budget<0||depth>20||!value)return false;
   if(value.type==='Literal')return typeof value.value==='number'&&Number.isFinite(value.value)&&value.value>=0&&value.value<=Number.MAX_SAFE_INTEGER;
   if(value.type==='Identifier'){
    const nodes=declarations.get(value.name);if(nodes?.length!==1||visiting.has(value.name))return false;
    visiting.add(value.name);const valid=read(nodes[0],depth+1);visiting.delete(value.name);return valid;
   }
   if(value.type==='BinaryExpression'&&['+','*'].includes(value.operator))return read(value.left,depth+1)&&read(value.right,depth+1);
   return value.type==='CallExpression'&&value.arguments.length===1&&member(value.callee,'Math','round')&&read(value.arguments[0],depth+1);
  };return read(node);
 };
 for(const key of ['ATP_FMT','CA','US_EXTRA','AU','UK'])requireValue(found[key]);
 contract='canada_rollup';field='CA';
 if(northAmerica.naTix||northAmerica.naUsd){
  const tickets=canadaField(northAmerica.naTix,'tickets'),usd=canadaField(northAmerica.naUsd,'usd');
  const values=sourceNumbers(canadaNode,[[tickets,'tickets'],[usd,'usd']],'CA');
  found.canada={tickets:values[tickets],usd:values[usd],combined:tickets!=='tickets'||usd!=='usd'};
  if(found.canada.combined){
   // Keep the measured chain coverage separate; overlapping cinemas cannot be
   // summed. Counts/value come from the published two-chain headline.
   requireValue(usd===tickets.replace(/Tix$/,'Usd'));
  }
 }else{
  // Historical reduced captures contain WT without its local NA declarations.
  // Keep their original Cineplex-only contract readable.
  found.canada={tickets:found.CA.tickets,usd:found.CA.usd,combined:false};
 }
 found.markets={};found.marketFields={};found.marketBindings={};
 if(found.worldwideExpression){
  contract='worldwide_rows';field='WT';
  found.world=worldNodes(found.worldwideExpression);
  for(const [,ticketNode,usdNode] of found.world.rows){
   const ticket=found.countryCell(ticketNode),money=found.countryCell(usdNode),code=ticket?.object?.name;
   if(!code)continue;
   if(['UK','AU'].includes(code))continue;
   contract='market_fields';field=code;
   requireValue(/^[A-Z]{2,3}$/.test(code)&&!['US','CA','NA'].includes(code)&&!Object.hasOwn(found.markets,code));const nodes=countryNodes.get(code);requireValue(nodes?.length===1);
   const tickets=ticket.property?.name,usd=zero(money)?'usd':money.property?.name;
   requireValue(member(ticket,code,tickets)&&numericField(tickets,'tickets')&&(zero(money)||member(money,code,usd)&&numericField(usd,'usd')));
   const fields=[[tickets,'tickets']];
   const declaresUsd=nodes[0].properties?.some(p=>p.key?.name===usd||p.key?.value===usd);
   if(!zero(money)||declaresUsd)fields.push([usd,'usd']);
   const values=sourceNumbers(nodes[0],fields,code),market={...values,tickets:values[tickets],usd:values[usd]};
   // A measured-zero market can publish its explicit $0 in the worldwide
   // row without declaring a separate dollar constant. Never infer missing
   // money for nonzero bookings or execute a source expression.
   const publishedZero=market.tickets===0&&market.usd===undefined&&zero(money);
   requireValue(integer(market.tickets)&&(integer(market.usd)||publishedZero));
   found.markets[code]={...market,...(publishedZero?{usd:0}:{})};
   found.marketBindings[code]={...values,...(publishedZero?{usd:0}:{})};
   found.marketFields[code]={tickets,usd};
  }
 }
 return found;
 }catch(error){throw parserContract(error,contract,field);}
}
function totals(row){requireValue(row&&['sold','seats','shows'].every(k=>integer(row[k]))&&row.sold<=row.seats);return {tickets:row.sold,seats:row.seats,shows:row.shows};}
const sum=(rows,key)=>rows.reduce((value,row)=>value+row[key],0);
export function parseBoxoffy(data,html,metadata,now=new Date()){
 let contract='film_contract';
 try{
 requireValue(data?.film==='Ramayana'&&data.region==='North America'&&String(metadata.id)==='656908'&&/^Ramayana(?::|$)/i.test(metadata.title));
 requireValue(/^\d{4}-\d{2}-\d{2}$/.test(data.releaseDate)&&releaseMatches(data.releaseDate,metadata),'source_release_mismatch');
 const scan=Date.parse(data.scan);requireValue(Number.isFinite(scan)&&scan<=+now+300000&&Array.isArray(data.metros)&&data.metros.length>0&&data.metros.length<1000);
 contract='map_totals';
 const total=totals(data.total),metros=data.metros.map(m=>{requireValue(typeof m.metro==='string'&&m.metro.length<=150&&integer(m.nVenues));return {...m,counts:totals(m.tot)};});
 for(const key of ['tickets','seats','shows'])requireValue(sum(metros.map(m=>m.counts),key)===total[key]);
 const dimensions=(field,partial=false)=>{const map=new Map();for(const m of metros)for(const [label,value]of Object.entries(m[field]||{})){requireValue(label.length<=100);const next=totals(value),old=map.get(label)||{tickets:0,seats:0,shows:0};map.set(label,{label,tickets:old.tickets+next.tickets,seats:old.seats+next.seats,shows:old.shows+next.shows});}const rows=[...map.values()];for(const key of ['tickets','seats','shows'])requireValue(partial?sum(rows,key)<=total[key]:sum(rows,key)===total[key]);if(partial)for(const m of metros)for(const key of ['sold','seats','shows'])requireValue(Object.values(m[field]||{}).reduce((n,row)=>n+row[key],0)<=m.tot[key]);return rows;};
 const formats=dimensions('byFmt',true),languages=dimensions('byLang',true);
 const partialFormats=['tickets','seats','shows'].some(key=>sum(formats,key)!==total[key]);
 const partialLanguages=['tickets','seats','shows'].some(key=>sum(languages,key)!==total[key]);
 let usGross=0;
 const {ATP_FMT:prices,CA,canada,US_EXTRA:extra,AU,UK,world,markets,marketFields,marketBindings,independent,estimates,expression,tableScalar,countryCell,nestedCountry,partialMapPricing}=constants(html,formats.map(row=>row.label),data);
 contract='format_prices';
 for(const row of formats){requireValue(typeof prices[row.label]==='number'&&prices[row.label]>0&&prices[row.label]<200);row.estimatedGross=Math.round(row.tickets*prices[row.label]);usGross+=row.estimatedGross;}
 if(partialFormats||partialLanguages){
  contract='partial_map_pricing';requireValue(world&&partialMapPricing,'parser_boxoffy_partial_map_pricing');
  requireValue(sum(formats,'tickets')>0&&['tickets','seats','shows'].every(key=>sum(formats,key)===sum(languages,key)));
  // Reproduce the source's explicit blend over measured formats and its single
  // rounding of the full map value. Missing formats/languages remain unassigned.
  let measured=0,measuredTickets=0;
  for(const metro of metros)for(const [label,row] of Object.entries(metro.byFmt||{})){measuredTickets+=row.sold;measured+=row.sold*prices[label];}
  usGross=Math.round(total.tickets*(measured/measuredTickets));
 }
 contract='map_dates';
 const dates=dimensions('byDate').sort((a,b)=>a.label.localeCompare(b.label));requireValue(Array.isArray(data.dates)&&JSON.stringify(dates.map(d=>d.label))===JSON.stringify([...data.dates].sort()));
 contract='us_extra_dates';
 requireValue(integer(extra.tickets)&&integer(extra.usd)&&integer(CA.tickets)&&integer(CA.usd)&&integer(CA.showtimes)&&integer(CA.cinemas)&&integer(AU.tickets)&&integer(AU.aud));
 const extraDates=Object.entries(extra.byDate || {});requireValue((extraDates.length>0 || extra.tickets===0 && extra.usd===0)&&extraDates.every(([day,count])=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&!data.dates.includes(day)&&integer(count))&&sum(extraDates.map(([,count])=>({count})),'count')===extra.tickets);
 for(const [day,count]of extraDates)dates.push({label:day,tickets:count,seats:null,shows:null});
 const usTickets=total.tickets+extra.tickets+(independent?.tickets||0),usValue=usGross+extra.usd+(independent?.usd||0);
 contract='australia_counts';
 // The national headline includes chains beyond this dated Event/HOYTS sample.
 // Reconcile its financial values with the complete worldwide roll-up below;
 // an incomplete date table is not another national ticket total.
 const auChains=[AU.ev,AU.hy],auChainTickets=auChains.every(row=>row&&integer(row.tickets))?sum(auChains,'tickets'):null;
 requireValue(auChainTickets===null||auChainTickets<=AU.tickets,'parser_boxoffy_australia_ticket_reconciliation');
 const auCoverage=auChainTickets!==null&&auChains.every(row=>integer(row.counted))&&integer(AU.ev.cinemas)&&integer(AU.hy.cinemasRead)
  &&(AU.hy.shows===undefined||integer(AU.hy.shows)&&AU.hy.counted<=AU.hy.shows)
  &&integer(AU.ev.counted+AU.hy.counted)&&integer(AU.ev.cinemas+AU.hy.cinemasRead)
  ?{shows:AU.ev.counted+AU.hy.counted,cinemas:AU.ev.cinemas+AU.hy.cinemasRead}:null;
 requireValue(world||auCoverage&&auChainTickets===AU.tickets);
 const regions=[
  {id:'north-america',label:'North America',currency:'USD',tickets:usTickets+canada.tickets,estimatedGross:usValue+canada.usd,partial:true,scope:'United States + Canada · Opening run',note:canada.combined?'Canada includes the source’s Cineplex minimum and Landmark seats unavailable, including held inventory. Ticket value uses assumed prices.':'Canada is a counted minimum; Landmark cinemas are excluded. Ticket value uses assumed prices.'},
  {id:'us',label:'United States',currency:'USD',tickets:usTickets,estimatedGross:usValue,partial:false,scope:'Opening run · All dates tracked',note:'Ticket counts are measured. Ticket value uses assumed format prices. Detailed formats and markets cover the published source dates.'},
  {id:'ca',label:'Canada',currency:'USD',tickets:canada.tickets,estimatedGross:canada.usd,shows:CA.showtimes,cinemas:CA.cinemas,partial:true,scope:canada.combined?'Cineplex + Landmark · Partial coverage':'Cineplex · Counted minimum',...(canada.combined?{countLabel:'Seats / tickets tracked'}:{}),note:canada.combined?'The published total includes Cineplex’s counted minimum and Landmark seats unavailable, including blocked seats. Show and cinema coverage shown here is Cineplex only; the chains’ cinema counts may overlap. US-dollar value uses an assumed price.':'Counts exclude Landmark and may miss tickets already sold in each auditorium’s emptiest show. US-dollar value uses an assumed price.'},
  {id:'au',label:'Australia',currency:'AUD',tickets:AU.tickets,estimatedGross:AU.aud,...(auCoverage||{}),partial:true,scope:AU.hy?.counted===AU.hy?.shows?'Event + HOYTS · Counted minimum':'Event + selected HOYTS shows · Counted minimum',note:AU.hy?.counted===AU.hy?.shows?'HOYTS uses published seat plans; Event is a recovered minimum. Held seats are not counted as sales. Values use observed and assumed ticket prices.':'Event is scanned; HOYTS is a partial manual count. Value uses observed HOYTS prices and assumed equivalents for Event.'},
 ];
 if(independent?.tickets){const us=regions.find(row=>row.id==='us');us.partial=true;us.countLabel='Tickets tracked';us.scope='Map + independent cinemas · Opening run';us.note+=` ${independent.tickets.toLocaleString('en-US')} independently tracked tickets are included in this headline but not assigned to the map's dates, formats, languages or cities.`;}
 if(!auCoverage||auChainTickets!==AU.tickets){const au=regions.find(row=>row.id==='au');au.countLabel='Tickets tracked';au.scope='Published Australian markets · Partial coverage';au.note=`The national ticket and value totals are published independently of the partial chain/date breakdown. ${auCoverage?'Show/cinema coverage shown here is the Event + HOYTS sample and can lag the national total.':'Show/cinema coverage could not be verified and is omitted.'} Values use observed and assumed ticket prices; held seats are not paid sales.`;}
 // UK is the current counted dataset. EU is an older schedule-only footprint
 // that can lag by shows or cinemas and must not veto a newer verified count.
 contract='uk_counts';
 requireValue(['tickets','gbp','seats','showsRead','showsTotal','cinemasRead','cinemasTotal'].every(key=>integer(UK[key]))&&UK.tickets<=UK.seats&&UK.showsRead<=UK.showsTotal&&UK.cinemasRead<=UK.cinemasTotal&&Number.isFinite(UK.atpGbp)&&UK.atpGbp>0&&UK.atpGbp<200&&Array.isArray(UK.byDate)&&UK.byDate.length>0&&UK.byDate.length<=20);
 contract='uk_dates';
 const ukDates=UK.byDate.map(([label,tickets])=>{requireValue(typeof label==='string'&&/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/.test(label)&&integer(tickets));const date=new Date(`${label} ${metadata.releaseDate.slice(0,4)} 12:00:00 GMT`);requireValue(Number.isFinite(+date));return {label:date.toISOString().slice(0,10),tickets,seats:null,shows:null};});
 // The national headline and the date table need not cover the same chains.
 // Accept a chain-only table only when every declared chain component
 // reconciles to the national headline. Never distribute other chains over dates.
 const chainFields=Object.keys(UK).filter(key=>/^[a-z][a-zA-Z]*Gone$/.test(key));
 const expandedChains=chainFields.some(key=>!['cwGone','scGone'].includes(key));
 const chainCounts=expandedChains || UK.cwGone!==undefined || UK.scGone!==undefined;
 contract='uk_chain_counts';
 if(chainCounts)requireValue(integer(UK.cwGone)&&integer(UK.scGone)&&chainFields.every(key=>integer(UK[key]))&&sum(chainFields.map(key=>({tickets:UK[key]})),'tickets')===UK.tickets&&UK.cwGone<=UK.seats);
 const ukDateTotal=sum(ukDates,'tickets'),cineworldDates=chainCounts&&ukDateTotal===UK.cwGone&&ukDateTotal!==UK.tickets;
 // A source-declared undated remainder may be kept outside the dated table.
 // Require the exact gap to be disclosed; never spread it across show dates.
 const undated=chainCounts?UK.cwGone-ukDateTotal:0;
 const partialDates=undated>0&&typeof UK.byDateNote==='string'&&new RegExp(`\\b${undated} (?:tickets|seats)\\b`).test(UK.byDateNote)&&/no date|undated|unallocated/i.test(UK.byDateNote)&&/not in (?:this|the) column/i.test(UK.byDateNote);
 const laggingDates=!!estimates&&chainCounts&&ukDateTotal<UK.cwGone;
 contract='uk_date_coverage';
 requireValue((ukDateTotal===UK.tickets||cineworldDates||partialDates||laggingDates)&&new Set(ukDates.map(row=>row.label)).size===ukDates.length);
 regions.push({id:'uk',label:'United Kingdom',currency:'GBP',tickets:UK.tickets,estimatedGross:UK.gbp,shows:UK.showsRead,cinemas:UK.cinemasRead,listedShows:UK.showsTotal,listedCinemas:UK.cinemasTotal,dates:ukDates,...(chainCounts?{countLabel:'Seats unavailable'}:{}),...(cineworldDates?{datesScope:'Cineworld only · Includes blocked seats'}:{}),partial:true,scope:'Cineworld + Showcase · Source estimate',note:chainCounts?`The source headline includes blocked seats, not just paid bookings: ${UK.cwGone.toLocaleString('en-IN')} Cineworld seats unavailable plus ${UK.scGone.toLocaleString('en-IN')} modelled Showcase seats. Show/cinema coverage is Cineworld only.${cineworldDates?' The date table also covers Cineworld only.':''} Estimated value is not paid box-office revenue.`:`Counts cover ${UK.cinemasRead} of ${UK.cinemasTotal} listed cinemas and ${UK.showsRead} of ${UK.showsTotal} shows. Ticket value uses an assumed £${UK.atpGbp.toFixed(2)} price. The source cannot distinguish held seats from sales reliably; booking counts may be estimates.`});
 if(expandedChains){
  const uk=regions.find(row=>row.id==='uk');
  uk.countLabel='Seats / tickets tracked';uk.scope='Multiple UK chains · Source estimate';
  const labels={cwGone:'Cineworld seats unavailable',scGone:'Showcase',vueGone:'Vue',othGone:'other-chain'};
  const chains=chainFields.map(key=>`${UK[key].toLocaleString('en-IN')} ${labels[key]||key.replace(/Gone$/,'')}`).join(', ');
  uk.note=`The source tracks ${chains} bookings after its adjustments. Cineworld counts can include blocked seats; other chains may use room-block corrections. Coverage is ${UK.showsRead} of ${UK.showsTotal} listed shows at ${UK.cinemasRead} of ${UK.cinemasTotal} cinemas.${cineworldDates?' The date table is Cineworld only; other chains are not assigned to dates.':''} Value uses an assumed £${UK.atpGbp.toFixed(2)} price and is not confirmed box-office revenue.`;
 }
 if(partialDates){const uk=regions.find(row=>row.id==='uk');uk.datesScope='Cineworld only · Partial dated coverage';uk.note+=` ${undated} Cineworld seats have no assigned date and are excluded from the date table. ${UK.byDateNote}`;}
 if(laggingDates){const uk=regions.find(row=>row.id==='uk');uk.datesScope='Cineworld only · Partial dated coverage';uk.note+=' The published date table lags the chain headline; the remaining counts are not assigned to dates.';}
 if(world){
  contract='worldwide_currency';
  requireValue(integer(UK.usd)&&integer(AU.usd));
  const anz=world.rows.some(row=>literal(row[0])==='Australia & NZ');
  if(anz){
   contract='new_zealand_counts';
   const nz=AU.nz;
   requireValue(AU.anzTix===true&&AU.anzUsd===true&&nz&&['tickets','nzd','usd','shows','cinemas'].every(key=>integer(nz[key]))&&Array.isArray(nz.byDate)&&nz.byDate.length>0&&nz.byDate.length<=20);
   requireValue(nz.byDate.every(row=>Array.isArray(row)&&typeof row[0]==='string'&&integer(row[1]))&&(estimates?sum(nz.byDate.map(row=>({tickets:row[1]})),'tickets')<=nz.tickets:sum(nz.byDate.map(row=>({tickets:row[1]})),'tickets')===nz.tickets)&&new Set(nz.byDate.map(row=>row[0])).size===nz.byDate.length);
   regions.push({id:'market-nz',label:'New Zealand',currency:'USD',tickets:nz.tickets,estimatedGross:nz.usd,shows:nz.shows,cinemas:nz.cinemas,partial:true,scope:estimates?'Published NZ markets · Partial coverage':'Event NZ · Counted minimum',note:`Source-published USD equivalent of NZ$${nz.nzd.toLocaleString('en-US')}. ${estimates?'The published date table has partial coverage; show/cinema coverage is the source’s Event NZ sample.':'HOYTS and independent cinemas are not counted.'} Not confirmed box-office revenue.`});
  }
  const na=regions[0],bindings={naTix:na.tickets,naUsd:na.estimatedGross,UK:{tickets:UK.tickets,usd:UK.usd,atpGbp:UK.atpGbp,fx:UK.fx},AU:{tickets:AU.tickets,usd:AU.usd,atpAud:AU.atpAud,fx:AU.fx,...(anz?{anzTix:AU.tickets+AU.nz.tickets,anzUsd:AU.usd+AU.nz.usd}:{})},...marketBindings};
  contract='worldwide_expressions';
  // Labels remain literals; only numeric cells use the bounded expression
  // reader. Reconcile every source row with the independently parsed markets.
  const rows=world.rows.map(row=>[literal(row[0]),...row.slice(1).map(node=>expression(node,bindings))]),seen=new Set();
  const expected=[['North America',na.tickets,na.estimatedGross],['United Kingdom',UK.tickets+(estimates?.uk.tickets||0),UK.usd+(estimates?.uk.usd||0)],anz?['Australia & NZ',bindings.AU.anzTix+(estimates?.au.tickets||0),bindings.AU.anzUsd+(estimates?.au.usd||0)]:['Australia',AU.tickets,AU.usd]];
  const covered=new Set([...regions.map(row=>row.label),...expected.map(row=>row[0]),...regions.map(row=>row.id.replace(/^market-/,'')), 'USA','CAN','GB','GBR','AUS','NZL','United States of America','Great Britain'].map(publishedOverseasMarketId));
  // A country table may repeat the children of a published parent total.
  // Verify those rows against the independently parsed country observations;
  // retain their existing IDs and count their parent contribution only once.
  const children=new Map(),childIndices=new Set(),countryReferences=new Set(['UK','AU','US','CA','AU.nz']);
  const addChild=(labels,tickets,usd)=>{for(const label of labels)children.set(publishedOverseasMarketId(label),{tickets,usd});};
  const us=regions.find(row=>row.id==='us'),ca=regions.find(row=>row.id==='ca');
  addChild(['United States','United States of America','US','USA'],us.tickets,us.estimatedGross);
  addChild(['Canada','CA','CAN'],ca.tickets,ca.estimatedGross);
  if(anz){
   addChild(['Australia','AU','AUS'],AU.tickets+(estimates?.au.tickets||0),AU.usd+(estimates?.au.usd||0));
   addChild(['New Zealand','NZ','NZL'],AU.nz.tickets,AU.nz.usd);
  }
  contract='worldwide_core_markets';
  requireValue(expected.every(row=>rows.some(value=>JSON.stringify(value)===JSON.stringify(row))));
  for(let i=0;i<rows.length;i++){
   contract='worldwide_market_rows';
   const [label,tickets,usd]=rows[i],publishedId=publishedOverseasMarketId(label);
   let rowCheck='market_identity';
   try{
   requireValue(publishedId);rowCheck='duplicate_market';requireValue(!seen.has(publishedId));
   rowCheck='ticket_count';requireValue(integer(tickets));rowCheck='usd_value';requireValue(integer(usd));seen.add(publishedId);
   if(expected.some(row=>row[0]===label))continue;
   if(publishedId===publishedOverseasMarketId('Rest of world')&&tickets===0&&usd===0)continue;
   const ticketCell=world.rows[i][1],usdCell=world.rows[i][2];
   rowCheck='market_reference';
   const ticketNode=countryCell(ticketCell),usdNode=countryCell(usdCell);
   if(tableScalar(ticketNode)&&tableScalar(usdNode)){
    rowCheck='market_overlap_or_value';
    const child=children.get(publishedId);
    if(child){requireValue(tickets===child.tickets&&usd===child.usd,'parser_boxoffy_market_overlap_or_value');childIndices.add(i);continue;}
    requireValue(!covered.has(publishedId)&&(tickets===0?usd===0:usd>0),'parser_boxoffy_market_overlap_or_value');
    regions.push({id:publishedId,label,currency:'USD',tickets,estimatedGross:usd,partial:true,scope:'Source-published market · Opening run',note:'Tickets and estimated USD value are explicitly published in the source worldwide table and reconcile with its total. They are not confirmed box-office revenue.'});
    covered.add(publishedId);continue;
   }
   if(ticketNode?.object?.type==='MemberExpression'){
    const market=nestedCountry(ticketNode,usdNode),child=children.get(publishedId);
    requireValue(tickets===market.tickets&&usd===market.usd);
    if(child){requireValue(tickets===child.tickets&&usd===child.usd,'parser_boxoffy_market_overlap_or_value');childIndices.add(i);continue;}
    rowCheck='market_overlap_or_value';
    requireValue(!covered.has(publishedId)&&!countryReferences.has(market.reference)&&(tickets===0?usd===0:usd>0),'parser_boxoffy_market_overlap_or_value');
    countryReferences.add(market.reference);
    regions.push({id:publishedId,label,currency:'USD',tickets,estimatedGross:usd,partial:true,scope:'Source-published market · Opening run',note:'Tickets and estimated USD value are explicitly published in the source worldwide table and reconcile with its total. They are not confirmed box-office revenue.'});
    covered.add(publishedId);continue;
   }
   const code=ticketNode?.object?.name;
   requireValue(Object.hasOwn(markets,code)&&member(ticketNode,code,marketFields[code].tickets)&&
    (member(usdNode,code,marketFields[code].usd)||zero(usdNode)&&tickets===0&&usd===0&&markets[code].usd===0)&&!regions.some(row=>row.id===`market-${code.toLowerCase()}`));
   regions.push({id:`market-${code.toLowerCase()}`,label,currency:'USD',tickets,estimatedGross:usd,partial:true,scope:'Source estimate · Opening run',note:'Bookings and estimated ticket value are the source’s published figures. Value is shown in $.'});
   covered.add(publishedId);countryReferences.add(code);
   }catch(error){
    // Only fixed diagnostic categories leave the parser. No source text,
    // numeric observations, function bodies or URLs are returned in failures.
    error.check=rowCheck;
    const shape=node=>({Literal:'literal',Identifier:'identifier',MemberExpression:'member',LogicalExpression:'fallback',CallExpression:'call',BinaryExpression:'arithmetic',ConditionalExpression:'conditional'})[node?.type]||'unsupported';
    error.ticketShape=shape(world.rows[i][1]);error.usdShape=shape(world.rows[i][2]);
    for(const [key,node]of [['ticketPath',world.rows[i][1]],['usdPath',world.rows[i][2]]]){
     const path=fieldPath(node);if(path)error[key]=[path.root,...path.keys].join('.');
    }
    throw parserContract(error,contract,`WT.rows.${i}.${(publishedId||'unknown').replaceAll('-','.').slice(0,70)}`);
   }
  }
  if(estimates)for(const id of ['uk','au']){
   const region=regions.find(row=>row.id===id),estimate=estimates[id];
   const name=estimate.name;
   region.tickets+=estimate.tickets;region.estimatedGross+=estimate.local;region.partial=true;region.countLabel='Seats / tickets tracked';
   region.scope=`Tracked chains + ${name} estimate · Opening run`;
   region.note+=` Includes ${estimate.tickets.toLocaleString('en-US')} ${name} tickets estimated by the source, valued at its assumed local price and exchange rate. These estimates are not assigned to show dates or counted show/cinema coverage.`;
  }
  const parts=regions.filter(row=>!['us','ca'].includes(row.id));
  const contributionRows=rows.filter((_row,i)=>!childIndices.has(i));
  contract='worldwide_totals';
  const totalTickets=expression(world.tix,bindings),totalUsd=expression(world.usd,bindings);
  requireValue(totalTickets===sum(parts,'tickets')&&totalUsd===contributionRows.reduce((n,row)=>n+row[2],0)&&totalTickets===contributionRows.reduce((n,row)=>n+row[1],0));
  for(const region of regions)if(region.id==='uk')region.usdEquivalent=UK.usd+(estimates?.uk.usd||0);else if(region.id==='au')region.usdEquivalent=AU.usd+(estimates?.au.usd||0);
  regions.unshift({id:'worldwide',label:'Worldwide',currency:'USD',tickets:totalTickets,estimatedGross:totalUsd,countryCount:parts.length+1,...(chainCounts?{countLabel:'Seats / tickets tracked'}:{}),partial:true,scope:'Tracked markets · Opening run',note:`Tracked markets: US, Canada, ${parts.filter(row=>row.id!=='north-america').map(row=>row.label).join(', ')}. Other markets are not yet counted. Values are estimates in $. ${expandedChains?'UK totals combine multiple chain observations and can include blocked seats; they are not paid ticket sales.':chainCounts?'UK counts include blocked seats and modelled Showcase seats; they are not paid ticket sales.':'UK booking counts are source estimates.'}`});
  if(estimates)regions[0].note+=` Includes source-modelled ${estimates.uk.name} and ${estimates.au.name} estimates; these are not measured ticket sales.`;
 }
 if(partialFormats||partialLanguages){const us=regions.find(row=>row.id==='us');us.partial=true;us.note+=` The source's format and language breakdowns cover ${sum(formats,'tickets').toLocaleString('en-US')} of ${total.tickets.toLocaleString('en-US')} map tickets. Unclassified tickets are not assigned to a format or language. The map ticket value uses the source-declared measured-format price blend applied to the full map count.`;}
 contract='map_languages';
 return {schemaVersion:1,sourceUrl:BOXOFFY_URL,releaseDate:data.releaseDate,fetchedAt:now.toISOString(),usScanAt:new Date(scan).toISOString(),regions,dates,formats,languages,...(partialFormats||partialLanguages?{formatScope:`Partial map coverage · ${sum(formats,'tickets').toLocaleString('en-US')} of ${total.tickets.toLocaleString('en-US')} map tickets`,languageScope:`Partial map coverage · ${sum(languages,'tickets').toLocaleString('en-US')} of ${total.tickets.toLocaleString('en-US')} map tickets`}:{}),cities:metros.sort((a,b)=>b.counts.tickets-a.counts.tickets).slice(0,5).map(m=>({label:m.metro,...m.counts})),detailScope:data.dates.join(', ')};
 }catch(error){throw parserContract(error,contract);}
}
export function overseasMovie(metadata,data){return {source:{id:OVERSEAS_ID,sourceName:'Boxoffy',sourceMovieId:null,canonicalUrl:BOXOFFY_URL,overseasBookingUrl:BOXOFFY_URL,advanceOnly:true,verifiedTitle:metadata.title,filmeeTitle:metadata.title,releaseYear:Number(metadata.releaseDate.slice(0,4)),releaseDate:metadata.releaseDate,tmdbId:656908,filmeeMovieId:'656908',posterPath:metadata.posterPath,availableLanguages:data.languages.map(row=>row.label).filter(label=>['Hindi','Tamil','Telugu','Kannada','Malayalam','English'].includes(label)),lastSuccessfulFetch:data.fetchedAt,lastDetailSuccessfulFetch:data.fetchedAt,sourceUpdatedAt:data.usScanAt},records:[],overseasAdvance:data,overseasAdvanceUnavailable:false,lastCheckedAt:data.fetchedAt,storage:'verified-snapshot',stale:false};}
export function attachOverseas(catalog,movie=snapshot,{seed=false}={}){
 const target=catalog.movies.find(m=>m.source.id!==OVERSEAS_ID&&!isRamayanaIndia(m)&&String(m.source.tmdbId || m.source.filmeeMovieId)==='656908'&&m.source.releaseDate===movie.source.releaseDate) || catalog.movies.find(m=>m.source.id===OVERSEAS_ID);
 if(!target)return {...catalog,movies:[...catalog.movies,movie]};
 const current=target.overseasAdvance,next=movie.overseasAdvance;
 const newer=latestOverseasAdvance(current,next)===next;
 const unavailable=movie.overseasAdvanceUnavailable || (seed || !newer) && target.overseasAdvanceUnavailable;
 return {...catalog,movies:catalog.movies.filter(m=>m===target || m.source.id!==OVERSEAS_ID).map(m=>m===target?{...m,...(newer?{overseasAdvance:next}:{}),overseasAdvanceUnavailable:!!unavailable,...(movie.overseasRefresh?{overseasRefresh:movie.overseasRefresh}:{}),source:{...m.source,...(m.source.id===OVERSEAS_ID && newer?movie.source:{}),overseasBookingUrl:BOXOFFY_URL,...(m.source.id!==OVERSEAS_ID?{aliasIds:[...new Set([...(m.source.aliasIds || []),OVERSEAS_ID])]}:{})}}:m)};
}
export const withOverseasSeed=(catalog,language)=>language==='Hindi'?attachOverseas(catalog,snapshot,{seed:true}):catalog;
export async function fetchOverseas(known=[],fetcher=fetch,{clock=()=>new Date()}={}){
 let stage='fetch';
 try{
  const deadline=AbortSignal.timeout(10000),key=(process.env.TMDB_KEY || process.env.TMDB_API_KEY || '').trim();if(!key)throw new Error('Film metadata unavailable');
  const [json,html,rawMovie]=await Promise.all([requestSource(FEED,{fetcher,deadline}),requestSource(BOXOFFY_URL,{fetcher,deadline}),requestSource(`https://api.themoviedb.org/3/movie/656908?api_key=${encodeURIComponent(key)}&append_to_response=release_dates`,{fetcher,deadline})]);
  stage='parse';const tmdb=JSON.parse(rawMovie),metadata={id:String(tmdb.id),title:tmdb.title,releaseDate:tmdb.release_date,releaseDates:tmdb.release_dates?.results,posterPath:tmdb.poster_path};
  const report=parseBoxoffy(JSON.parse(json),html,metadata,clock());requireValue(report.regions[0]?.id==='worldwide');
  return {...overseasMovie({...metadata,releaseDate:report.releaseDate},report),overseasRefresh:{attemptedAt:clock().toISOString(),status:'validated'}};
 }catch(error){
  const old=known.find(m=>m.overseasAdvance)||snapshot;
  return {...old,overseasAdvanceUnavailable:true,stale:true,overseasRefresh:{attemptedAt:clock().toISOString(),status:'failed',...diagnostic(error,stage)}};
 }
}
