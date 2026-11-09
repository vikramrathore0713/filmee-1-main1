import {load} from 'cheerio';
import {amountInCrore} from './sacnilk.js';
import {normalize} from './match.js';
import {annotateCollections} from '../../utils/collectionModel.js';
export function parseCollectionHub(html,url,previous,at){
 const $=load(html),slug=new URL(previous.source.canonicalUrl).pathname.split('/').pop();
 if(new URL(url).origin!=='https://www.sacnilk.com'||new URL(url).pathname!=='/big-release/'+slug||!$('a[href]').toArray().some(a=>new URL($(a).attr('href'),url).href===previous.source.canonicalUrl)||normalize($('h1').first().text())!==normalize(previous.source.verifiedTitle))throw new Error('Hub identity changed');
 const table=$('table').filter((_,t)=>/India net/i.test($(t).find('thead').text())&&/Worldwide/i.test($(t).find('thead').text())).first();
 const headings=table.find('thead th').toArray().map(h=>$(h).text().trim().toLowerCase());
 if(!headings.includes('india net')||!headings.includes('gross'))throw new Error('Hub columns changed');
 const section=table.closest('section').length?table.closest('section'):table.parent().parent();
 const clock=section.find('.br-updated').last().text().match(/Updated (\d{1,2}) ([A-Za-z]{3}) (\d{4}), (\d{1,2}):(\d{2}) (AM|PM) IST/);
 const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 const financialUpdatedAt=clock?new Date(`${clock[3]}-${String(months.indexOf(clock[2])+1).padStart(2,'0')}-${clock[1].padStart(2,'0')}T${String(Number(clock[4])%12+(clock[6]==='PM'?12:0)).padStart(2,'0')}:${clock[5]}:00+05:30`).toISOString():null;
 if(financialUpdatedAt&&Date.parse(financialUpdatedAt)>Date.parse(at)+60000)throw new Error('Hub clock ahead');
 const records=[];
 table.find('tbody tr').each((_,tr)=>{const cells=$(tr).children('td,th'),day=Number(cells.first().text().match(/Day\s+(\d+)/)?.[1]);if(!day)return;
  const date=new Date(Date.parse(previous.source.releaseDate+'T12:00:00Z')+(day-1)*86400000).toISOString().slice(0,10);
  const printed=cells.first().find('small').text();const expectedLabel=new Date(date+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});if(!printed.includes(expectedLabel))throw new Error('Hub collection date mismatch');
  const footfallIndex=headings.indexOf('footfalls'),footfallText=footfallIndex>=0?cells.eq(footfallIndex).text().trim():'';
  const footfallMatch=footfallText.match(/^([\d,.]+)\s*(lakh|Cr)?$/i);
  const footfalls=footfallMatch?Math.round(Number(footfallMatch[1].replaceAll(',',''))*(footfallMatch[2]?.toLowerCase()==='lakh'?1e5:footfallMatch[2]?1e7:1)):null;
  for(const [i,h]of headings.entries()){
   const mapping={'india net':['india_net','all','India'],gross:['india_gross','all','India'],overseas:['overseas_gross','all','overseas'],worldwide:['worldwide_gross','all','worldwide']};
   const info=mapping[h]||(['hindi','kannada','telugu','tamil','malayalam','english'].includes(h)?['india_net',h,'India']:null);if(!info||!cells.eq(i).text().includes('₹')||cells.eq(i).find('small').text().match(/Day\s*\d/i))continue;
   const [metric,language,territory]=info;
   records.push({id:`sacnilk-hub|${previous.source.id}|${date}|${language}|${metric}`,movieId:previous.source.id,metric,language,territory,scope:'daily',currency:'INR',unit:'crore',amount:amountInCrore(cells.eq(i).text()),collectionDate:date,reportingPeriod:date,releaseDay:day,status:null,...(language==='all'&&metric==='india_net'&&footfalls!=null?{footfalls}:{}),financialUpdatedAt,sourceUrl:url,importedAt:at});
  }
 });
 if(!records.length)throw new Error('Hub day rows unavailable');
 return annotateCollections({...previous,records,source:{...previous.source,collectionSourceUrl:url}},at);
}
