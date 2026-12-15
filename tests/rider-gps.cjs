const assert=require('assert'),vm=require('vm'),fs=require('fs');
const src=p=>fs.readFileSync(p,'utf8');
const ctx={auth:{currentUser:{phoneNumber:'+911'},onAuthStateChanged(){}},location:{search:'?job=test',hash:''},URLSearchParams,Notification:{permission:'granted',requestPermission:async()=>'granted'},setInterval(){},setTimeout(){},clearTimeout(){},addEventListener(){},navigator:{permissions:{query:async()=>({state:'granted'})},serviceWorker:{ready:{}},geolocation:{getCurrentPosition:f=>f(),watchPosition:f=>f({timestamp:Date.now(),coords:{latitude:22,longitude:88}}),clearWatch(){}}},firebase:{messaging:()=>({getToken:async()=>'token',onMessage(){}}),firestore:{FieldValue:{serverTimestamp(){}}}}};
const obj={doc:()=>obj,get:async()=>({data:()=>({active:true})}),set:async()=>{},onSnapshot(...args){args[typeof args[0]==="function"?0:1]({exists:true,metadata:{},data:()=>({active:true,version:2,name:'Demo',phone:'+919999999999',pin:{lat:22.123,lon:88.234},total:299,session:'a',started:{toMillis:Date.now}})})}};
ctx.db={collection:()=>obj,doc:()=>obj};ctx.riderApp=ctx.firebase;ctx.window=ctx;ctx.riderRegistration={};const events={},nodes=[];ctx.addEventListener=(k,f)=>events[k]=f;ctx.sessionStorage={getItem:()=>'a',setItem(){},removeItem(){}};
const cells={},el=k=>cells[k]??={scrollIntoView(){},add(){},querySelectorAll(){return []},before(){},after(){},children:[],querySelector(){},focus(){},select(){},showModal(){this.open=true},close(){this.open=false},append(){},replaceChildren(){},classList:{toggle(){}},getContext:()=>({drawImage(c){assert.equal(c,el('code'))},fillRect(x,y,w,h){if(!x)global.pixels=Buffer.alloc(w*w,255);else for(let row=y;row<y+h;row++)pixels.fill(0,row*el('code').width+x,row*el('code').width+x+w)}})};
ctx.document={documentElement:{classList:{scrollIntoView(){},add(){}}},querySelector:s=>el(s.replace('#','')),getElementById:el,addEventListener(){},createElement:tag=>{const node={tag,append(){},prepend(){},setAttribute(){},addEventListener(){}};nodes.push(node);return node}};
Object.assign(ctx,{crypto:require('crypto'),localStorage:{setItem(k,v){this[k]=v},getItem(k){return this[k]},removeItem(k){delete this[k]}},Option:function(){},AbortController,BGUI:{tr:s=>s},BGMaps:{clear(){},update(){},trip(m,p){assert.equal(p.lat,22.123)}}});vm.createContext(ctx);
const timers=new Map();ctx.setTimeout=(f,n)=>{timers.set(n,f);return n};ctx.clearTimeout=n=>timers.delete(n);
let good,bad,backup,writes=0;
ctx.navigator.userAgent='Android';el('nativeLaunch').removeAttribute=()=>{};
ctx.navigator.geolocation.watchPosition=(f,e)=>{good=f;bad=e;return 1};
ctx.navigator.geolocation.getCurrentPosition=f=>backup=f;
obj.set=async p=>{if(p.fix)writes++};
vm.runInContext(src('rider.js'),ctx);
const wait=()=>new Promise(r=>setImmediate(r));
const fix=accuracy=>({timestamp:Date.now(),coords:{latitude:22,longitude:88,accuracy}});
(async()=>{
el('tripHealth').dataset={};
await wait();assert(good,el('state').textContent);bad({code:2});assert(!el('start').hidden);
await good(fix(700));await good({...fix(4),timestamp:Date.now()-45000});await good({...fix(20),coords:{latitude:91,longitude:88,accuracy:20}});assert.equal(writes,0)
timers.get(3500)();backup(fix(500));assert.equal(writes,0);backup(fix(120));await wait();assert.equal(writes,1);assert(el('start').hidden);await good(fix(20));assert.equal(writes,2);
assert.equal(el('gpsPrecision').textContent,'±20 m');assert.equal(el('tripHealth').dataset.signal,'good');await good(fix(95));assert.equal(el('gpsPrecision').textContent,'±20 m')
bad({code:1});console.log(el('state').textContent);assert(el('state').textContent.includes('Chrome'));await good(fix(10));assert.equal(writes,2);
el('start').onclick();timers.get(12000)();assert(!el('start').hidden);el('start').onclick();await good(fix(10));assert.equal(writes,3);assert(!el('collect').hidden);console.log('GPS fallback, accuracy upgrade, denial, timeout, retry PASS')
})()
;(async()=>{
 let radius,removed=false,drag,mode,pans=0,frames=0,loads=0;
 const map={panTo(){pans++},getZoom:()=>16,setZoom(){},setCenter(){},fitBounds(){frames++},addListener(k,cb){drag=cb;return {remove(){}}}};
 const maps={Circle:class{setCenter(){}setRadius(v){radius=v}setMap(v){removed=v===null}},LatLngBounds:class{extend(){}},event:{addListenerOnce(){}},Polyline:class{setMap(){}},importLibrary:async()=>({Route:{computeRoutes:async()=>{loads++;return {routes:[{path:[1,2],distanceMeters:1200,durationMillis:360000}]}}}})};
 const c={document:{documentElement:{lang:'en'},createElement:()=>({style:{},setAttribute(){},remove(){}})},google:{maps},BGGoogle:{ready:async()=>{},create:()=>map,pin:()=>({move(){},remove(){}})}};
 c.window=c;vm.runInNewContext(src('rider/maps.js'),c);
 const info={},set=m=>mode=m;
 await c.BGMaps.trip({append(){}},{lat:22.2,lon:88.1},info,set);
 await c.BGMaps.update({lat:22,lon:88,accuracy:18});
 assert.equal(radius,18);assert.match(info.textContent,/ETA/);
 c.BGMaps.focusTrip('follow',set);assert(pans);drag();assert.equal(mode,'free');
 const before=pans;await c.BGMaps.update({lat:22.01,lon:88,accuracy:9});assert.equal(pans,before);assert.equal(radius,9);assert.equal(loads,1);
 c.BGMaps.focusTrip('route',set);assert(frames>1);c.BGMaps.clear();assert(removed);
 console.log('PASS map follow, fit, accuracy circle, route throttle and cleanup')
})()
