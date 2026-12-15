const fs=require('fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 try{
 const p=await b.newPage(),errors=[];
 p.on('pageerror',e=>{errors.push(e);console.error(e)});
 p.setDefaultTimeout(4000)
 await p.route('**/*',route=>{
 const u=new URL(route.request().url()),path=u.pathname.slice(1);
 if(u.hostname!=='rider.test'||!fs.existsSync(path))return route.abort()
 if(path==='rider/index.html')return route.fulfill({contentType:'text/html',body:fs.readFileSync(path,'utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'')})
 return route.fulfill({path})
 })
 for(const w of [390,320,600]){
 await p.setViewportSize({width:w,height:880})
 await p.goto('https://rider.test/rider/index.html')
 if(w===320){const font=fs.readFileSync(require.resolve('@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-600-normal.woff2')).toString('base64');await p.addStyleTag({content:'@font-face{font-family:NotoBN;src:url(data:font/woff2;base64,'+font+')}body,body *{font-family:NotoBN, sans-serif!important}'})}
 await p.evaluate(w=>{localStorage.bgLang=w===320?'bn':'en';localStorage.bgNight=w===600?'1':'0'},w)
 await p.addScriptTag({url:'/rider/dashboard.js'})
 await p.evaluate(()=>{
 const el=id=>document.getElementById(id);
 window.BGMaps={distance:()=>2.4,plot:async()=>{el('overviewMap').style.background='#dae8de'}};
 window.RiderLedger=(n,p,fn)=>fn({total:'₹1,640',commission:'₹180',cash:'₹800',online:'₹840',due:'₹200',count:6})
 Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:f=>f({timestamp:Date.now(),coords:{latitude:22,longitude:88}})}})
 el('loadingCards').hidden=true;el('inbox').hidden=false;el('state').textContent='1 ready for pickup';
 const ui=window.riderUI=BGUI.setup('+910000000000',{onSnapshot(){}},{name:'Sandip'})
 const item=document.createElement('div');item.innerHTML='<a href="#">Trip</a><span class="estimate"></span><span class="seq"></span>';item.orderKey='BG4FC4E3';item.started=Date.now()-660000;item.stopData={name:'Riya Sen',address:'Gotalahat Road, Bibirhat',pin:{lat:22,lon:88},total:450,discountPaise:5000}
 item.querySelector('a').onclick=e=>{e.preventDefault();window.pay=item.payFocus};
 el('jobs').append(item);el('count').textContent=2;el('upcoming').innerHTML='<section class="offer"><strong>New pickup · #0A4B83</strong><p>Bake &amp; Grill · Ready for pickup · ₹320</p><button class="primary">Accept order</button></section>';ui.render()
 })
 await p.waitForTimeout(350)
 await p.screenshot({path:'/tmp/rider'+w+'.png'})
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await p.evaluate(()=>{
   window.accepted=0;
   document.querySelector('#upcoming button').onclick=()=>window.accepted++;
   riderUI.offer([{id:'demo',assignment:'test',phone:'OPEN',total:320}],'',false)
 })
 await p.waitForSelector('#pickupOffer[open]')
 await p.click('#takeOffer');assert.equal(await p.evaluate(()=>window.accepted),1)
 await p.click('[data-tab="0"]')
 await p.click('#featurePay');assert(await p.evaluate(()=>window.pay))
 await p.click('#featureRoute');await p.waitForSelector('#mapPage #overviewMap')
 await p.click('[data-tab="0"]');await p.click('#viewOrders');await p.waitForSelector('#jobs')
 await p.click('[data-tab="3"]');await p.waitForSelector('#money')
 await p.addScriptTag({url:'/rider-ledger.js'})
 await p.evaluate(()=>{
   window.db={collection:name=>({where(){return this},onSnapshot(opts,cb){
     const data=name==='riderReceipts'?{commissionPaise:3000,cashPaise:20000,onlinePaise:25000,method:'split',amount:450}:{paise:10000};
     cb({metadata:{},docs:[{id:'demo',data:()=>({...data,completed:{toMillis:()=>Date.now()}})}]});return ()=>{}
   }})};
   RiderLedger(document.querySelector('#ledger'),'+910000000000',()=>{})
 })
 for(const period of await p.locator('#ledger .period button').all()){
   await period.click();assert.equal(await p.locator('.insights meter').evaluateAll(ms=>ms.reduce((a,m)=>a+m.value,0)),3000)
 }
 await p.click('.deposits summary')
 assert((await p.locator('.deposits').innerText()).includes('₹100'))
 await p.click('#ledger details:last-child summary')
 await p.locator('#ledger details:last-child div p').first().waitFor()
 assert((await p.locator('#ledger details:last-child').innerText()).includes('₹250'))
 await p.screenshot({path:'/tmp/riderwallet'+w+'.png',fullPage:true})
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await p.click('[data-tab="4"]');await p.waitForSelector('#profilePage')
 assert.equal(errors.length,0)
 console.log('PASS',w)
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)})
