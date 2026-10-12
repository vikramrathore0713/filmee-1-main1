import {chromium} from '@playwright/test';

// Read ordinary logged-out public pages with the browser's existing TLS trust.
// A challenge or access denial is a failed probe, not a count observation.
const browser=await chromium.launch({headless:true});
const page=await browser.newPage();
let denied=false;
try{
    for(const url of ['https://in.bookmyshow.com/','https://in.bookmyshow.com/explore/upcoming-movies-chennai']){
        try{
            const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:30_000});
            if(response?.status()===200)await page.waitForTimeout(3000);
            const text=await page.locator('body').innerText();
            const challenge=/verify you are human|access denied|sorry, you have been blocked|checking your browser|just a moment|captcha/i.test(text);
            const accessible=response?.status()===200 && !challenge;
            console.log(JSON.stringify({url,status:response?.status(),title:await page.title(),accessible,body:text.slice(0,500)}));
            if(!accessible)denied=true;
        }catch(error){denied=true;console.log(JSON.stringify({url,accessible:false,error:error.message.slice(0,350)}));}
    }
}finally{await browser.close();}
if(denied)process.exitCode=1;
