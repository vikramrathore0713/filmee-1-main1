import {expect,test} from '@playwright/test';

for(const standalone of [false,true])for(const theme of ['dark','light']){
 test(`${standalone?'Home Screen':'browser'} ${theme} launch sets an opaque status bar before hydration`,async({page})=>{
  await page.addInitScript(({theme,standalone})=>{
   localStorage.setItem('theme',theme);
   Object.defineProperty(navigator,'standalone',{configurable:true,value:standalone});
  },{theme,standalone});
  await page.route('https://**/*',route=>route.abort());
  // Exercise the real HTML bootstrap independently of React's later theme
  // effect, so it cannot hide a translucent flash during a cold PWA launch.
  await page.route('**/index.tsx*',route=>route.abort());
  await page.goto('/');
  await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute('content',theme==='light'?'default':'black');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content',theme==='light'?'#ffffff':'#09090b');
  await expect(page.locator('html')).toHaveClass(new RegExp(theme));
  await expect(page.locator('#root')).toBeEmpty();
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content',/viewport-fit=cover/);
  await page.reload();
  await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute('content',theme==='light'?'default':'black');
 });
}
