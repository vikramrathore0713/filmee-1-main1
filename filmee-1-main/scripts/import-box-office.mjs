import { writeFile } from 'node:fs/promises';
import { fetchPilot } from '../server/box-office/sacnilk.js';
import { matchMovie } from '../server/box-office/match.js';
import { applyImport } from '../server/box-office/store.js';
const data=await fetchPilot();Object.assign(data.source,await matchMovie(data.source));
await writeFile(new URL('../server/box-office/pilot-snapshot.json',import.meta.url),JSON.stringify(applyImport(null,data,data.source.lastSuccessfulFetch),null,2)+'\n');
console.log(JSON.stringify({source:data.source,records:data.records.length,totals:data.records.filter(r=>r.scope==='cumulative').map(r=>({metric:r.metric,amount:r.amount,unit:r.unit}))},null,2));
