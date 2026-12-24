(()=>{
 const el=id=>document.getElementById(id),bn=localStorage.getItem('bgLang')==='bn',tr=(en,b)=>bn?b:en;
 const root=document.documentElement;
 const dark=matchMedia('(prefers-color-scheme: dark)');
 function theme(){const v=localStorage.getItem('bgNight');root.classList.toggle('night',v===null?dark.matches:v==='1')}
 theme();dark.addEventListener?.('change',theme);
 document.addEventListener('click',e=>{if(e.target.closest('button:not(:disabled)'))navigator.vibrate?.(12)});
 if(bn){
  root.lang='bn';document.querySelectorAll('[data-bn]').forEach(n=>n.textContent=n.dataset.bn);
  for(const [key,val] of Object.entries({install:'অ্যাপ ইনস্টল',alerts:'নোটিফিকেশন ও GPS চালু করুন',start:'GPS চালু করুন',stop:'GPS বন্ধ রাখুন',back:'সব ডেলিভারি',cash:'নগদ',online:'UPI QR',fullCash:'পুরো নগদ',showBalance:'QR দেখান',finish:'ডেলিভারি সম্পূর্ণ',refreshInbox:'রিফ্রেশ',sound:'অ্যালার্ট পরীক্ষা',lang:'English',empty:'নতুন অর্ডার এখানে দেখাবে।'}))el(key).textContent=val;
  el('cashInput').placeholder='নগদ টাকার পরিমাণ';
  document.querySelector('[for="cashInput"]').textContent='বিলের নগদ অংশ (₹)';
  el('hint').textContent='ডেলিভারি চলাকালীন GPS শেয়ার হচ্ছে। স্ক্রিন চালু রাখুন। ফোন লক করলে GPS থামতে পারে।';
 }
 let audio;
 function unlock(){if(window.AudioContext){audio??=new AudioContext();audio.resume().catch(()=>{})}}
 window.addEventListener('pointerdown',unlock,{once:true});
 function ring(){
   navigator.vibrate?.([180,100,180]);
   if(audio?.state!=='running')return;
   for(const [i,hz] of [660,880,990].entries()){
     const osc=audio.createOscillator(),gain=audio.createGain(),at=audio.currentTime+i*.16;
     osc.frequency.value=hz;gain.gain.setValueAtTime(.14,at);gain.gain.exponentialRampToValueAtTime(.001,at+.29);
     osc.connect(gain);gain.connect(audio.destination);osc.start(at);osc.stop(at+.3);
   }
 }
 function network(){
   el('network').hidden=navigator.onLine;
   el('network').textContent=tr('Offline · Waiting for connection','ইন্টারনেট সংযোগ নেই');
 }
 window.addEventListener('offline',network);window.addEventListener('online',network);network();
 function setup(phone,account,profile){
   const titles=bn?['হোম','অর্ডার','ম্যাপ','ওয়ালেট','প্রোফাইল']:['Home','Orders','Map','Wallet','Account'];
   const tabs=[...document.querySelectorAll('#dock button')];
   root.classList.add('onShift');
   const face=document.createElement('span');face.id='shiftFace';el('notice').before(face);
   function chip(id,label,ok){const n=el(id);n.textContent=label;n.classList.toggle('ok',ok)}
   function health(){
     chip('netChip',navigator.onLine?tr('Online','ইন্টারনেট'):tr('Offline','অফলাইন'),navigator.onLine);
     chip('pushChip',tr('Alerts','অ্যালার্ট'),Notification.permission==='granted');
     chip('gpsChip','GPS',!!here&&Date.now()-lastFix<90000);
   }
   for(const event of ['online','offline','focus'])window.addEventListener(event,health);
   let lastFix=0,page=0,points=[],here=null,onDuty=true,nearest=false;
   const heading=document.querySelector('h1');
   const name=profile.name||'Rider';
   el('myName').textContent=name;el('myPhone').textContent=phone;
   const hour=Number(new Date().toLocaleString('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',hourCycle:'h23'}));
   el('hello').textContent=tr(hour<12?'Good morning, ':hour<17?'Good afternoon, ':'Good evening, ','নমস্কার, ')+name;
   el('profilePage').append(el('install'),el('installHelp'));
   el('profilePage').prepend(el('health'));
   el('inboxBell').hidden=false;
   el('inboxBell').onclick=()=>{show(1);if(el('upcoming').children.length)el('upcoming').scrollIntoView({block:'center'})};
   el('mapOpen').onclick=()=>show(2);
   el('viewOrders').onclick=()=>show(1);
   el('summary').onclick=()=>show(3);
   el('summary').tabIndex=0;
   el('summary').setAttribute('role','button');
   el('summary').onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();show(3)}};
   const pic='bgPic:'+phone;
   function avatar(){
     const src=localStorage.getItem(pic);
     face.textContent=el('portrait').textContent=name.slice(0,1).toUpperCase();
     if(src?.startsWith('data:image/jpeg;base64,')){
       const img=new Image();img.src=src;el('portrait').replaceChildren(img);face.replaceChildren(img.cloneNode());
     }
   }
   avatar();
   el('photo').onchange=async()=>{
     const file=el('photo').files[0];if(!file)return;
     try{
       const img=await createImageBitmap(file),size=Math.min(img.width,img.height),c=document.createElement('canvas');
       c.width=c.height=160;c.getContext('2d').drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,0,0,160,160);img.close();
       localStorage.setItem(pic,c.toDataURL('image/jpeg',.85));avatar();
     }catch{alert('Photo unavailable on this device.')}
   };
   function duty(d){
     onDuty=d.onDuty!==false;
     el('duty').textContent=onDuty?tr('● Online','● অনলাইন'):tr('○ Off duty','○ অফলাইন');
     el('duty').classList.toggle('away',!onDuty);
     el('rate').textContent=tr('Commission per delivery · ','প্রতি ডেলিভারি কমিশন · ')+(d.commissionPaise==null?tr('Unset','সেট করা নেই'):'₹'+d.commissionPaise/100);
   }
   duty(profile);el('duty').hidden=false;
   account.onSnapshot(s=>{if(s.exists)duty(s.data())});
   el('duty').onclick=async()=>{
     if(onDuty&&!confirm(tr('Pause new pickup offers? Existing orders stay with you.','নতুন অর্ডারের অফার বন্ধ করবেন? চলতি অর্ডার থাকবে।')))return;
     try{await account.update({onDuty:!onDuty})}catch{alert('Unable to update duty status.')}
   };
   function drawMap(){
     const card=el('featured'),first=el('jobs').firstElementChild,p=points[0],map=el('overviewMap');
     card.hidden=page!==0||!first||!p;
     if(!card.hidden){
       el('featureId').textContent='#'+first.orderKey.slice(-6);
       el('featureName').textContent=p.name||tr('Delivery','ডেলিভারি');
       el('featureAddress').textContent=p.address||tr('Open for details','বিস্তারিত দেখুন');
       el('featureSum').textContent=p.total==null?'—':'₹'+Number(p.total).toLocaleString('en-IN',{maximumFractionDigits:2});
       el('featureEta').textContent=first.querySelector('.estimate').textContent.split(' · ').slice(p.total==null?0:1).join(' · ');
       const pay=el('featurePay');
       pay.textContent=p.total==null?tr('Open delivery','ডেলিভারি খুলুন'):tr('Collect payment','পেমেন্ট নিন');
       pay.onclick=()=>{if(first.isConnected){first.payFocus=p.total!=null;first.querySelector('a').click()}};
       el('featureName').onclick=()=>first.querySelector('a').click();
       el('featureRoute').onclick=()=>{if(p.pin)show(2);else first.querySelector('a').click()};
     }
     if(page!==2&&card.hidden)return;
     if(page===2&&map.parentNode!==el('mapPage'))el('mapKey').before(map);
     if(page===0&&map.parentNode!==el('miniMap'))el('miniMap').append(map);
     map.hidden=page===0?!p.pin:!points.some(s=>s.pin)&&!here;
     if(map.hidden)return;
     el('mapKey').textContent=points.filter(s=>s.pin).length?tr('Numbers match the stops below · Blue is you','নম্বর অনুযায়ী নিচে অর্ডার দেখুন · নীল চিহ্ন আপনি'):tr('No customer pins yet','কোনও পিন নেই');
     BGMaps.plot(page===0?[p]:points,here).catch(()=>{map.hidden=true;el('mapKey').textContent=tr('Map unavailable','ম্যাপ পাওয়া যায়নি')});
   }
   function show(i){
     page=i;root.dataset.page=i;
     heading.textContent=i?titles[i]:tr('My deliveries','আমার ডেলিভারি');
     tabs.forEach((b,k)=>{b.classList.toggle('selected',k===i);b.setAttribute('aria-current',k===i?'page':'false')});
     el('summary').hidden=i!==0;el('routes').hidden=i>2;el('mapPage').hidden=i!==2;
     el('money').hidden=i!==3;el('profilePage').hidden=i!==4;
     if(i===4)navigator.permissions?.query({name:'geolocation'}).then(p=>{el('permissions').textContent='GPS · '+p.state+'   |   Push · '+Notification.permission}).catch(()=>{});
     drawMap();window.scrollTo(0,0);
   }
   tabs.forEach((b,i)=>{b.onclick=()=>show(i);b.querySelector('span').textContent=titles[i]});

   el('lang').onclick=()=>{localStorage.setItem('bgLang',bn?'en':'bn');location.reload()};
   function mode(){const v=localStorage.getItem('bgNight');el('mode').textContent=tr('Theme · ','থিম · ')+(v===null?tr('Auto','অটো'):v==='1'?tr('Dark','গাঢ়'):tr('Light','হালকা'))}
   mode();el('mode').onclick=()=>{const v=localStorage.getItem('bgNight');if(v==='0')localStorage.removeItem('bgNight');else localStorage.setItem('bgNight',v===null?'1':'0');theme();mode()};
   el('sound').onclick=()=>{unlock();setTimeout(ring,100)};
   function locate(){
     navigator.geolocation.getCurrentPosition(p=>{here={lat:p.coords.latitude,lon:p.coords.longitude};lastFix=p.timestamp||Date.now();health();render()},()=>{chip('gpsChip','GPS',false);el('state').textContent=tr('Location unavailable','GPS পাওয়া যায়নি')},{maximumAge:15000,timeout:10000,enableHighAccuracy:true});
   }
   el('locate').onclick=locate;
   const auto=el('autoNext'),pref='bgNext:'+phone;
   auto.checked=localStorage.getItem(pref)==='1';
   auto.onchange=()=>localStorage.setItem(pref,auto.checked?'1':'0');
   let plan=[],revision=0;
   const smart=el('smart'),info=el('routeInfo'),multi=el('multi');
   const key=p=>JSON.stringify([p.id,p.pin?.lat,p.pin?.lon]);
   el('planHome').onclick=()=>{show(1);el('planning').open=true;smart.click()};
   function reset(){
     revision++;plan=[];info.textContent='';multi.hidden=true;smart.disabled=false;
   }
   smart.onclick=async()=>{
     reset();
     const rev=revision;
     smart.disabled=true;info.textContent=tr('Planning stops…','রুট সাজানো হচ্ছে…');
     try{
       const {coords}=await new Promise((ok,no)=>navigator.geolocation.getCurrentPosition(ok,no,{maximumAge:15000,timeout:10000,enableHighAccuracy:true}));
       if(rev!==revision)return;
       here={lat:coords.latitude,lon:coords.longitude};lastFix=Date.now();health();
       const pool=points.filter(p=>p.pin),ordered=[];
       let from=here;
       while(pool.length){
         pool.sort((a,b)=>BGMaps.distance(from,a.pin)-BGMaps.distance(from,b.pin));
         ordered.push(pool.shift());from=ordered.at(-1).pin;
       }
       // Improve the open path without adding a return trip or another API request.
       if(ordered.length<=26)for(let pass=0;pass<4;pass++){
         let changed=false;
         for(let i=0;i<ordered.length-1;i++)for(let j=i+1;j<ordered.length;j++){
           const a=i?ordered[i-1].pin:here,b=ordered[i].pin,c=ordered[j].pin,d=ordered[j+1]?.pin;
           const dist=BGMaps.distance;
           if(dist(a,c)+(d?dist(b,d):0)+.005<dist(a,b)+(d?dist(c,d):0)){
             ordered.splice(i,j-i+1,...ordered.slice(i,j+1).reverse());changed=true;
           }
         }
         if(!changed)break;
       }
       if(ordered.length<2){info.textContent=tr('Need two pinned stops','দুটি পিন প্রয়োজন');return}
       const xy=p=>({lat:p.lat,lng:p.lon});
       let route=ordered,source=tr('Direct distance','সরাসরি দূরত্ব');
       if(ordered.length<=26)try{
         await BGGoogle.ready();
         const {Route}=await google.maps.importLibrary('routes');
         const via=ordered.slice(0,-1);
         const {routes}=await Route.computeRoutes({origin:xy(here),destination:xy(ordered.at(-1).pin),travelMode:'DRIVING',routingPreference:'TRAFFIC_UNAWARE',
           intermediates:via.map(p=>({location:xy(p.pin)})),optimizeWaypointOrder:true,fields:['optimizedIntermediateWaypointIndices','distanceMeters','durationMillis']});
         const r=routes[0],indices=r.optimizedIntermediateWaypointIndices??(via.length===1?[0]:[]);
         if(indices.length===via.length&&new Set(indices).size===via.length&&indices.every(i=>via[i])&&r.distanceMeters){
           route=[...indices.map(i=>via[i]),ordered.at(-1)];
           source='Google Maps · '+(r.distanceMeters/1000).toFixed(1)+' km'+(Number.isFinite(r.durationMillis)?' · ~'+Math.max(1,Math.ceil(r.durationMillis/60000))+tr(' min driving',' মিনিট যাত্রা'):'');
         }
       }catch{}
       if(rev!==revision)return;
       plan=route.map(key);nearest=false;
       el('sort').textContent=tr('Newest first','নতুন আগে');
       info.textContent=source+' · '+route.length+tr(' stops · Unpinned orders last','টি স্টপ · পিন ছাড়া অর্ডার শেষে');
       render();
     }catch{if(rev===revision)info.textContent=tr('Check GPS and retry','GPS দেখে আবার চেষ্টা করুন')}
     finally{if(rev===revision)smart.disabled=false}
   };
   el('sort').onclick=()=>{if(plan.length){reset();render();return}nearest=!nearest;el('sort').textContent=nearest?tr('Newest first','নতুন আগে'):tr('Nearest first','কাছের অর্ডার আগে');if(nearest)locate();else render()};
   function render(){
     const list=el('jobs');
     const items=[...list.children];
     for(const link of items){
       const s=link.stopData||{};
       link.km=here&&s.pin?BGMaps.distance(s.pin,here):Infinity;
       const minutes=Math.ceil((link.started+1200000-Date.now())/60000);
       const label=link.querySelector('.estimate');
       label.textContent=[s.total!=null?'₹'+s.total+(s.discountPaise>0?tr(' · Discount included ₹',' · ছাড় অন্তর্ভুক্ত ₹')+(s.discountPaise/100).toFixed(2):''):'',Number.isFinite(link.km)?link.km.toFixed(1)+tr(' km direct',' কিমি সরাসরি'):'',minutes>0?minutes+tr(' min left',' মিনিট বাকি'):tr('Over 20 min','২০ মিনিট পেরিয়েছে')].filter(Boolean).join(' · ');
       label.classList.toggle('late',minutes<=0);
       if(minutes<=0&&!link.warned){link.warned=true;ring()}
     }
     const rank=a=>{const i=plan.indexOf(key({...a.stopData,id:a.orderKey}));return i<0?Infinity:i};
     items.sort((a,b)=>plan.length?rank(a)-rank(b):nearest?a.km-b.km||b.started-a.started:b.started-a.started);
     points=items.map((a,i)=>{
       if(list.children[i]!==a)list.insertBefore(a,list.children[i]||null);
       a.querySelector('.seq').textContent=i+1;
       return {...a.stopData,id:a.orderKey};
     });
     const pins=points.filter(p=>p.pin);
     smart.hidden=pins.length<2;
     el('planHome').hidden=smart.hidden;
     multi.hidden=true;
     if(plan.length){
       const valid=pins.filter(p=>plan.includes(key(p)));
       if(valid.length!==pins.length||valid.length<2)reset();
       else{
         if(valid.length!==plan.length)info.textContent=tr('Remaining stops · ','বাকি স্টপ · ')+valid.length;
         const stops=valid.slice(0,4).map(p=>p.pin.lat+','+p.pin.lon);
         multi.href='https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='+encodeURIComponent(stops.pop())+'&waypoints='+encodeURIComponent(stops.join('|'));
         multi.hidden=false;
         multi.textContent='Google Maps · '+Math.min(4,valid.length)+tr(' stops ↗','টি স্টপ ↗');
       }
     }
     drawMap();
   }
   navigator.serviceWorker?.addEventListener?.('message',event=>{
     if(event.data?.type==='BG_OPEN_RIDER_ORDERS'&&!el('inbox').hidden&&!root.classList.contains('onTrip'))show(1);
   });
   const check=el('checkPwa');
   if(check){
     const version=55;
     el('pwaInfo').textContent=(matchMedia('(display-mode: standalone)').matches||navigator.standalone?tr('Installed','ইনস্টল করা আছে'):tr('Browser','ব্রাউজার'))+' · BG Rider '+version;
     const idle=()=>!document.hidden&&!el('inbox').hidden&&!root.classList.contains('onTrip')&&!el('jobs').children.length&&!el('upcoming').children.length&&el('syncQueue').hidden&&el('loadingCards').hidden&&!el('pickupOffer').open&&navigator.onLine!==false&&page===0;
     async function checkVersion(auto=false){
       if(check.disabled||(auto&&!idle()))return;
       const msg=el('updateResult');
       check.disabled=true;msg.textContent=tr('Checking…','দেখছি…');
       try{
         const r=await fetch('/rider/index.html?v='+Date.now(),{cache:'no-store'});
         const next=Number((await r.text()).match(/\/rider\.js\?v=(\d+)/)?.[1]);
         if(!r.ok||!next)throw Error();
         if(next>version&&auto&&idle()){
           const flag='bgAutoReload:'+next;
           if(!sessionStorage.getItem(flag)){
             sessionStorage.setItem(flag,'1');
             location.replace('/rider/?v='+next);return;
           }
         }
         if(next<=version)msg.textContent=tr('Up to date','সর্বশেষ ভার্সন চলছে');
         else{
           msg.textContent=tr('Update available. Reload when ready.','নতুন ভার্সন এসেছে। সুবিধামতো রিলোড করুন।');
           check.textContent=tr('Reload app','রিলোড করুন');
           check.onclick=()=>{if(!el('inbox').hidden&&navigator.onLine!==false)location.replace('/rider/?v='+next+'&tab=4')};
         }
       }catch{msg.textContent=tr('Check internet and retry','ইন্টারনেট দেখে আবার চেষ্টা করুন')}
       finally{check.disabled=false}
     }
     check.onclick=()=>checkVersion();
     setTimeout(()=>checkVersion(true),20000);
     setInterval(()=>checkVersion(true),15*60000);

   }
   const tab=Number(new URLSearchParams(location.search).get('tab'));
   document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!el('inbox').hidden)locate()});
   setInterval(()=>{if(!document.hidden&&!el('inbox').hidden)health()},30000);
   health();show([1,2,3,4].includes(tab)?tab:0);locate();
   RiderLedger(el('ledger'),phone,s=>{
     for(const [key,value] of Object.entries({dailyTotal:s.total,earned:s.commission,completed:s.count,dailyCash:s.cash,dailyOnline:s.online,dueShop:s.due}))el(key).textContent=value;
   });
   const modal=el('pickupOffer'),skipped=new Set();
   let current='',offers=[],busy='',away=false;
   function dismiss(){if(current)skipped.add(current);current='';modal.close()}
   el('skipOffer').onclick=dismiss;
   modal.oncancel=e=>{e.preventDefault();dismiss()};
   function offer(list,lock,leaving){
     offers=list;busy=lock;away=leaving;
     const row=list.find(o=>o.phone==='OPEN'&&o.assignment&&o.total!=null&&!skipped.has(o.assignment));
     if(!row||lock||leaving||document.hidden||root.classList.contains('onTrip')||!el('syncQueue').hidden||navigator.onLine===false){
       if(modal.open)modal.close();current='';return;
     }
     if(!modal.showModal)return;
     current=row.assignment;
     el('offerNumber').textContent='#'+row.id.slice(-6);
     el('offerValue').textContent='₹'+Number(row.total).toLocaleString('en-IN',{maximumFractionDigits:2});
     el('takeOffer').onclick=()=>{
       const index=offers.findIndex(o=>o.assignment===current&&o.phone==='OPEN');
       const target=el('upcoming').children[index]?.querySelector('button.primary');
       if(!target||target.disabled||busy||away||navigator.onLine===false)return;
       dismiss();show(1);target.click();
     };
     if(!modal.open){modal.showModal();el('skipOffer').focus()}
   }
   document.addEventListener('visibilitychange',()=>offer(offers,busy,away));
   window.addEventListener('offline',()=>{if(modal.open)modal.close()});
   return {render,show,offer};
 }
 window.BGUI={tr,ring,setup};
})();
