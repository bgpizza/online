const fs=require('fs'),assert=require('assert'),{chromium}=require('playwright-core');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 const p=await b.newPage(),s=fs.readFileSync('master.js','utf8');
 await p.setContent('<style>body{background:#f2f5f6;margin:14px}'+fs.readFileSync('dispatch.css','utf8')+'</style><div id="dispatchReviews"></div><input id="orderSearch"><input id="orderDay">');
 await p.addScriptTag({content:`
 const MASTER_UID='test',auth={currentUser:{uid:'test'}},esc=String,helpChime=()=>true,currentOrders=[],renderOrderTabs=()=>{},renderOrderBoard=()=>{};
 const time={toDate:()=>new Date(1797344100000),toMillis:()=>Date.now()-7600000};
 const db={collection:n=>({where(){return this},onSnapshot(...args){args.find(x=>typeof x==='function')({metadata:{},docs:[{id:'BG7D2265EA99542BA8',data:()=>({phone:n==='riderUpcoming'?'OPEN':'+919000000001',started:time,onlinePaise:30600,at:time,updated:{toMillis:()=>Date.now()-181000}})}]});return ()=>{}}})};
 ${s.slice(s.indexOf('  function monitorReviews'),s.indexOf('  const issueSeen'))}
 monitorReviews();`});
 for(const width of [1100,390,320]){
 await p.setViewportSize({width,height:900});assert.equal(await p.locator('.act').count(),3);console.log(width);assert(await p.evaluate(()=>Array.from(document.querySelectorAll('#dispatchReviews div,#dispatchReviews summary,#dispatchReviews button')).every(e=>e.scrollWidth<=e.clientWidth+1)));
 await p.locator('#dispatchReviews').screenshot({path:'/tmp/card'+width+'.png'})}
 await p.locator('.late button').click();assert(await p.locator('#orderSearch').inputValue());await p.locator('.renew summary').click();assert(!await p.locator('.renew button').isVisible());console.log('PASS responsive, search, collapse');await b.close()
})().catch(e=>{console.error(e);process.exit(1)})

async function checkHours(){
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 try{
 const page=await b.newPage(),html=fs.readFileSync('master.html','utf8'),js=fs.readFileSync('master.js','utf8');
 await page.setContent('<style>'+fs.readFileSync('quick-hours.css','utf8')+'</style>'+html.match(/<button[^>]+id="shopToggle"[^]*?<\/button>/)[0]+'<details>'+html.match(/<form id="shopHoursForm"[^]*?<\/form>/)[0]+'</details>'+html.match(/<dialog id="quickHours"[^]*?<\/dialog>/)[0]);
 await page.addScriptTag({content:"const $=s=>document.querySelector(s);window.writes=[];const db={collection:()=>({doc:()=>({set:async(x)=>writes.push(x)})})};"+js.slice(js.indexOf('const shopToggle='),js.indexOf('function renderDeliveryControl'))+";renderShopHoursSettings({shopOpensAt:'11:00'});renderShopToggle({})"});
 page.setDefaultTimeout(3000);
 for(const width of [320,1100]){
 await page.setViewportSize({width,height:720});
 await page.click('#shopToggle');assert.equal(await page.inputValue('#shopOpensAt'),'11:00');
 assert(await page.evaluate(()=>document.querySelector('#quickHours').scrollWidth<=document.querySelector('#quickHours').clientWidth));
 await page.fill('#shopOpensAt','22:00');await page.click('#saveShopHours');await page.click('#hoursDismiss');
 await page.waitForSelector('details #shopHoursForm',{state:'attached'});
 }
 await page.click('#shopToggle');await page.fill('#shopOpensAt','11:30');await page.click('#saveShopHours');
 assert.deepEqual(await page.evaluate(()=>writes),[{shopOpensAt:'11:30',shopClosesAt:'22:00'}]);
 await page.keyboard.press('Escape');await page.waitForSelector('details #shopHoursForm',{state:'attached'});
 assert.equal(await page.inputValue('#shopOpensAt'),'11:30');
 console.log('PASS quick hours');
 }finally{await b.close()}
}
checkHours().catch(e=>{console.error(e);process.exit(1)});
