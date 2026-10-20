import {appendFileSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {verifiedBrowserRun} from './ci-coverage.mjs';
export const regressionSpecs=['predict','prediction-share','box-office-overseas','ramayana-india-advance','filmee-interest','bms-tracker','movie-interest-ticket','fluid-navigation','navigation-loading','scroll-memory'];
export function browserScope(paths,{event='pull_request',full=false,draft=false}={}){
 if(event==='pull_request'&&draft)return {browser:false,fullCore:false,matrix:{include:[]}};
 const specs=new Set();
 const all=event==='push'||full||paths.some(p=>/^(filmee-1-main\/(?:App|index|vite.config|playwright.config)|filmee-1-main\/(?:src|contexts|hooks)\/|\.github\/workflows\/filmee-predict-checks)/.test(p));
 if(all)regressionSpecs.forEach(s=>specs.add(s));
 for(const p of paths){
  if(/filmee-1-main\/(?:components|pages|services|utils|tests\/e2e)\//.test(p)){
   if(/predict|prediction/i.test(p))['predict','prediction-share'].forEach(s=>specs.add(s));
   else if(/bms|bookmyshow|filmeeinterest|filmee-interest/i.test(p))['bms-tracker','filmee-interest'].forEach(s=>specs.add(s));
   else if(/boxoffice|box-office|overseas|ramayana|refreshschedule/i.test(p))['box-office-overseas','ramayana-india-advance'].forEach(s=>specs.add(s));
   else regressionSpecs.forEach(s=>specs.add(s));
  }
 }
 const files=full?'tests/e2e':[...specs].map(s=>`tests/e2e/${s}.spec.ts`).join(' ');
 const projects=[{project:'desktop-chromium',browser:'chromium'},{project:'mobile-webkit',browser:'webkit'},...(full?[{project:'mobile-chromium',browser:'chromium'}]:[])];
 return {browser:!!files,fullCore:full||regressionSpecs.every(spec=>specs.has(spec)),matrix:{include:files?projects.map(project=>({...project,specs:files})):[]}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=browserScope(readFileSync(0,'utf8').trim().split('\n'),{event:process.env.CI_EVENT,full:process.env.CI_FULL==='true',draft:process.env.CI_DRAFT==='true'});
 let coverageRun='';
 if(process.env.CI_EVENT==='push'&&process.env.CI_TREE_MATCHED==='true'){
  coverageRun=await verifiedBrowserRun({repository:process.env.GITHUB_REPOSITORY,sha:process.env.CI_REUSE_COMMIT,tree:process.env.CI_REUSE_TREE,token:process.env.CI_CHECKS_TOKEN})||'';
  if(coverageRun){result.browser=false;result.matrix={include:[]};console.log(JSON.stringify({event:'browser_coverage_reused',coverageRun}));}
 }
 if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,`browser=${result.browser}\nfull_core=${result.fullCore}\ncoverage_run=${coverageRun}\nmatrix=${JSON.stringify(result.matrix)}\n`);
 console.log(JSON.stringify(result));
}
