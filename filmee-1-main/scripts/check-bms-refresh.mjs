import {appendFileSync} from 'node:fs';
import {trackerNeedsRefresh} from '../utils/bmsTracker.js';

// Public saved data only: this check performs no scraping or private writes.
let due=true;
try {
 const response=await fetch(`${process.env.BASE_URL}/api/bookmyshow-interests?tracker=1`,{signal:AbortSignal.timeout(10000)});
 if(response.ok)due=trackerNeedsRefresh(await response.json());
} catch { /* A failed/expired public read needs the authorized recovery job. */ }
if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,`due=${due}\n`);
console.log(due?'BMS scheduled period needs recovery.':'BMS eligible pool is current; no refresh requested.');
