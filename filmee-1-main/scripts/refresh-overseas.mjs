import {appendFileSync} from 'node:fs';
const endpoint=new URL(process.env.IMPORT_URL);
if(endpoint.protocol!=='https:'||!endpoint.hostname.endsWith('.vercel.app')||endpoint.pathname!=='/api/box-office')throw new Error('Unexpected overseas endpoint');
const identityUrl=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);identityUrl.searchParams.set('audience','filmee-box-office');
const identity=await fetch(identityUrl,{headers:{Authorization:`Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}`},signal:AbortSignal.timeout(15000)});
if(!identity.ok)throw new Error(`OIDC HTTP ${identity.status}`);
const token=(await identity.json()).value;if(typeof token!=='string')throw new Error('Missing scheduled identity');console.log(`::add-mask::${token}`);
endpoint.searchParams.set('target','overseas');
const response=await fetch(endpoint,{method:'POST',headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(60000)});
const result=await response.json();console.log(JSON.stringify(result));
if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,`Overseas: ${result.status}\n\nLast success: ${result.lastSuccessAt||'none'}; source observation: ${result.sourceTimestamp||'none'}.\n`);
if(!response.ok||!['refreshed','cooldown'].includes(result.status)||result.status==='cooldown'&&result.failure)process.exitCode=1;
if(response.ok&&result.status==='refreshed'&&result.preview)console.log(JSON.stringify({event:'overseas_preview_validation',validated:true,sourceTimestamp:result.sourceTimestamp}));
if(response.ok&&result.status==='refreshed'&&!result.preview){
 const read=new URL(endpoint);read.search='';read.searchParams.set('language','Hindi');read.searchParams.set('movie','overseas-ramayana-656908');read.searchParams.set('verify',process.env.GITHUB_SHA||String(Date.now()));
 let verified=false;
 for(let attempt=0;attempt<3;attempt++){
  const published=await fetch(read,{cache:'no-store',signal:AbortSignal.timeout(15000)});
  const body=await published.json(),movie=body.movies?.[0],data=movie?.overseasAdvance;
  verified=published.ok&&movie.storage==='firestore'&&!movie.overseasAdvanceUnavailable&&data?.usScanAt===result.sourceTimestamp&&Date.parse(data.fetchedAt)>=Date.parse(result.lastAttemptAt);
  console.log(JSON.stringify({event:'overseas_database_round_trip',preview:result.preview,verified,sourceTimestamp:data?.usScanAt,checkedAt:data?.fetchedAt,storage:movie?.storage,worldwideTickets:data?.regions?.[0]?.tickets,worldwideEstimatedValue:data?.regions?.[0]?.estimatedGross,currency:data?.regions?.[0]?.currency}));
  if(verified)break;
  await new Promise(resolve=>setTimeout(resolve,2000));
 }
 if(!verified)throw new Error('Verified overseas write was not retrieved through the public API');
}
