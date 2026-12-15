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
