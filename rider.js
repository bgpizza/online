(async()=>{
 const state=document.querySelector('#state'),start=document.querySelector('#start'),stop=document.querySelector('#stop');
 const id=new URLSearchParams(location.search).get('job')||decodeURIComponent(location.hash.slice(1));
 const el=id=>document.getElementById(id);
 if(id.includes('/'))return state.textContent='Invalid link';
 el('back').hidden=!id;
 document.querySelector('h1').textContent=id?'Delivery • '+id.slice(-6):'My deliveries';
 await window.customerAuthReady;
 if(!window.auth?.currentUser?.phoneNumber){
   document.querySelector('a[href="/account/"]').hidden=false;
   state.textContent='After signing in, return here and refresh.';
   return;
 }
 const phone=auth.currentUser.phoneNumber;
 const device=db.collection('riderDevices').doc(phone);
 auth.onAuthStateChanged(u=>{if(u?.phoneNumber!==phone)location.reload();});

 const account=db.collection('riderAccounts').doc(phone);
 let ready=false,offLedger;
 const gpsPermission=navigator.permissions?.query({name:'geolocation'}).catch(()=>null);
 const profile=await account.get({source:'server'});
 if(!profile.data()?.active)return state.textContent='Ask Master to enable this rider account • '+phone;
 account.onSnapshot(s=>{if(!s.data()?.active)location.reload()});
 const alerts=el('alerts');
 state.textContent='Notifications and GPS are required to work. Location is shared only during an active trip.';
 alerts.hidden=false;
 async function enter(){
   alerts.disabled=true;
   try{
     if(!window.Notification||(Notification.permission!=='granted'&&await Notification.requestPermission()!=='granted'))throw Error();
     const VAPID_KEY='BD8gsCB9m77XRsjC1n0sgdTCZM_s6a6pjXJhbuP3iYV0euXIiwmni9-duvE5snYKB_cmfUieX9FmgiF5oNxFABo';
     const reg=await Promise.race([window.riderRegistration,new Promise(res=>setTimeout(()=>res(null),12000))]);
     if(!reg)throw Error('Restart Chrome and open the rider site again.');
     const register=async()=>{
     const token=await firebase.messaging().getToken({serviceWorkerRegistration:reg,vapidKey:VAPID_KEY});
     if(!token)throw Error();
     let known;try{known=sessionStorage.getItem('bgRegistered:'+phone)}catch{}
     if(known!==token||!id){
       if(known===token){device.set({token}).catch(()=>{el('notice').textContent='Push registration failed • Refresh to retry'});return;}
       await device.set({token});
       try{sessionStorage.setItem('bgRegistered:'+phone,token)}catch{}
     }
     };
     const gps=await gpsPermission;
     await Promise.all([register(),gps?.state==='granted'?Promise.resolve():new Promise((ok,no)=>navigator.geolocation.getCurrentPosition(ok,no,{timeout:16000,maximumAge:45000,enableHighAccuracy:true}))]);
     alerts.hidden=true;ready=true;
     el('notice').textContent=profile.data().name||'Delivery partner';
     firebase.messaging().onMessage(p=>{if(['RIDER_DISPATCH','RIDER_UPCOMING'].includes(p.data?.type))reg.showNotification(p.data.type==='RIDER_UPCOMING'?'New order • Bake & Grill':'Delivery assigned • Bake & Grill',{body:'Open My deliveries',data:{url:'/rider/'}})});
     setInterval(()=>{if(Notification.permission!=='granted')location.reload()},4000);
     navigator.permissions?.query({name:'geolocation'}).then(p=>{p.onchange=()=>{if(p.state!=='granted')location.reload()}}).catch(()=>{});
     openWork();
   }catch(e){alerts.disabled=false;alerts.hidden=false;state.textContent=window.Notification?.permission!=='granted'?'Enable notifications in site settings and retry.':e.code===1||e.code===2||e.code===3?'Enable precise GPS and retry.':'Could not connect • '+(e.code||e.message||'Check notifications and GPS');}
 }
 alerts.onclick=enter;
 if(window.Notification?.permission==='granted'&&(await gpsPermission)?.state==='granted')enter();
 function openWork(){
 if(!id){
   el('inbox').hidden=false;
   el('moneyTab').onclick=()=>{
     el('routes').hidden=true;el('money').hidden=false;
     el('moneyTab').classList.add('selected');el('routeTab').classList.remove('selected');
     if(!offLedger)offLedger=RiderLedger(el('ledger'),phone);
   };
   el('routeTab').onclick=()=>{
     el('routes').hidden=false;el('money').hidden=true;
     el('routeTab').classList.add('selected');el('moneyTab').classList.remove('selected');
   };
   const cards=new Map();
   function card(j){
     const link=document.createElement('a');
     link.href='/rider/?job='+encodeURIComponent(j.id);
     link.onclick=()=>{try{sessionStorage.setItem('bgTrip:'+j.id,j.session)}catch{}};
     link.innerHTML='<span class="initial"></span><span class="who"><strong></strong><span class="meta"><b></b><time></time></span><span class="area"></span></span><span class="go" aria-hidden="true">›</span>';
     const text=(key,value)=>link.querySelector(key).textContent=value;
     text('b','#'+j.id.slice(-6));
     text('time',j.started.toDate().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'}));
     function fill(d){
       const name=String(d.name||'').trim();
       text('strong',name||'Order #'+j.id.slice(-6));
       text('.initial',name?name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase():'•');
       text('.area',d.address||'Open delivery');
     }
     fill({});
     let asked=false;
     const off=db.collection('riderStops').doc(j.id).onSnapshot({includeMetadataChanges:true},s=>{
       if(s.metadata.fromCache)return;
       const d=s.data()||{};fill(d);
       if(!asked&&!d.name&&d.version!==2){
         asked=true;
         firebase.app().functions('us-central1').httpsCallable('riderRefreshStopV1')({id:j.id}).catch(()=>{});
       }
     },()=>fill({}));
     return {link,off,session:j.session};
   }
   el('refreshInbox').onclick=async()=>{
     const button=el('refreshInbox');button.disabled=true;
     try{
       const [live,next]=await Promise.all(['riderJobs','riderUpcoming'].map(n=>db.collection(n).where('phone','==',phone).get({source:'server'})));
       jobs=live.docs.map(d=>({id:d.id,...d.data()})).filter(j=>j.started).sort((a,b)=>b.started.toMillis()-a.started.toMillis());
       upcoming=next.docs.map(d=>({id:d.id,...d.data()}));draw();
     }catch{state.textContent='Could not refresh • Check connection'}finally{button.disabled=false}
   };
   let jobs=[],upcoming=[];
   db.collection('riderUpcoming').where('phone','==',phone).onSnapshot({includeMetadataChanges:true},s=>{
     upcoming=s.metadata.fromCache?[]:s.docs.map(d=>({id:d.id,...d.data()}));
     draw();
   },()=>{upcoming=[];draw()});
   function draw(){
     const active=jobs.filter(j=>Date.now()-j.started.toMillis()<7200000);
     const pending=upcoming.filter(o=>!active.some(j=>j.id===o.id));
     state.textContent=active.length?active.length+' ready for delivery':pending.length?'Waiting for dispatch':'Connected • Waiting for orders';
     const queue=el('upcoming');queue.replaceChildren();
     for(const o of pending){
       const row=document.createElement('section');
       row.textContent='Order #'+o.id.slice(-6)+' • '+o.status+' — opens at Out for Delivery';
       queue.append(row);
     }
     el('count').textContent=active.length;
     for(const [key,c] of cards)if(!active.some(j=>j.id===key&&j.session===c.session)){
       c.off();c.link.remove();cards.delete(key);
     }
     const list=el('jobs');
     active.forEach((j,i)=>{
       if(!cards.has(j.id))cards.set(j.id,card(j));
       const link=cards.get(j.id).link;
       if(list.children[i]!==link)list.insertBefore(link,list.children[i]||null);
     });
     el('empty').hidden=active.length>0||pending.length>0;
   }
   const tick=setInterval(draw,30000);
   db.collection('riderJobs').where('phone','==',phone).onSnapshot({includeMetadataChanges:true},snap=>{
     if(snap.metadata.fromCache){jobs=[];upcoming=[];draw();state.textContent='Reconnecting…';return;}
     jobs=snap.docs.map(d=>({id:d.id,...d.data()})).filter(j=>j.started).sort((a,b)=>b.started.toMillis()-a.started.toMillis());
     draw();
   },()=>{clearInterval(tick);jobs=[];draw();state.textContent='Inbox unavailable. Refresh to retry.';});
   return;
 }

 start.hidden=stop.hidden=el('hint').hidden=false;
 let total,method='',upi='',fresh=0,done=false;
 const finish=el('finish'),collect=el('collect');
 const dest=el('destination');
 const scan=el('scan'),input=el('cashInput'),received=el('received');
 function closeScan(){if(scan.open)scan.close()}
 function paise(raw){
   const value=String(raw).trim();
   return /^\d+(?:\.\d{1,2})?$/.test(value)?Math.round(Number(value)*100):NaN;
 }
 const money=p=>'₹'+(p/100).toFixed(2);
 function parts(){
   const bill=Math.round(total*100),cashPaise=method==='online'?0:paise(input.value);
   if(!method||!Number.isSafeInteger(bill)||!Number.isSafeInteger(cashPaise)||cashPaise<0||cashPaise>bill)return null;
   const onlinePaise=bill-cashPaise;
   return {cashPaise,onlinePaise,method:onlinePaise===0?'cash':cashPaise===0?'online':'split'};
 }
 function redraw(){
   closeScan();received.checked=false;finish.disabled=true;
   const p=parts();
   el('cashBox').hidden=method!=='cash';
   el('breakdown').textContent=!method?'':!p?'Enter cash from ₹0 to ₹'+total.toFixed(2):'Cash '+money(p.cashPaise)+'  ·  Online '+money(p.onlinePaise);
   const needQR=!!p?.onlinePaise;
   el('showBalance').hidden=el('payment').hidden=!needQR;
   el('showBalance').disabled=!upi;
   el('payee').textContent=upi?'Customer enters the online amount in their UPI app.':'Waiting for shop UPI ID…';
   el('verifyPay').hidden=finish.hidden=!p||(needQR&&!upi);
   el('verifyText').textContent=needQR?'I checked the shop received '+money(p.onlinePaise)+' online'+(p.cashPaise?' and collected '+money(p.cashPaise)+' cash.':'.'):'I collected the full amount in cash.';
 }
 function showQR(){
   const p=parts();
   if(!p?.onlinePaise||!upi||!fresh||Date.now()-fresh>55000||collect.hidden)return;
   const show=true;
     const payload='upi://pay?pa='+encodeURIComponent(upi)+'&pn=Bake%20%26%20Grill&cu=INR';
     const qr=new RiderQR(-1,0);qr.addData(payload);qr.make();
     const canvas=el('code'),n=qr.getModuleCount(),ctx=canvas.getContext('2d');
     canvas.width=canvas.height=(n+8)*8;
     ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
     ctx.fillStyle='#000';
     for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*8,(y+4)*8,8,8);
     if(show&&fresh&&Date.now()-fresh<=55000&&!collect.hidden){
       const copy=el('scanCode');
       copy.width=copy.height=canvas.width;
       copy.getContext('2d').drawImage(canvas,0,0);
       scan.showModal();
     }

 }
 function choose(key){
   method=key;
   for(const k of ['cash','online'])el(k).classList.toggle('selected',k===key);
   redraw();
 }
 el('cash').onclick=()=>{choose('cash');input.focus();input.select()};
 el('online').onclick=()=>{choose('online');showQR()};
 el('fullCash').onclick=()=>{input.value=total.toFixed(2);redraw()};
 input.oninput=redraw;
 el('showBalance').onclick=showQR;
 received.onchange=()=>{finish.disabled=!received.checked};
 el('online').disabled=true;
 db.doc('dispatchConfig/payment').onSnapshot({includeMetadataChanges:true},s=>{
   upi=s.metadata.fromCache?'':s.data()?.upi||'8240266267@okbizaxis';
   el('online').disabled=!upi;
   redraw();
 });
 let submitting=false;
 finish.onclick=async()=>{
   const p=parts();
   if(!p||submitting||!received.checked||finish.disabled||collect.hidden||(p.onlinePaise&&!upi))return;
   if(!fresh||Date.now()-fresh>55000||Notification.permission!=='granted')return alert('Wait for fresh GPS and alerts.');
   if(!confirm('Mark #'+id.slice(-6)+' delivered? Cash '+money(p.cashPaise)+' + Online '+money(p.onlinePaise)))return;
   submitting=true;finish.disabled=true;finish.textContent='Syncing…';
   try{
     await firebase.app().functions('us-central1').httpsCallable('finishRiderDeliveryV1')({id,...p,session,amount:total,upi});
     done=true;end('Delivered');location.replace('/rider/');
   }catch(e){alert(e.message||'Refresh and check the delivery before retrying.');submitting=false;finish.textContent='Delivered';redraw();}
 };
 let session,watch=null,last=0,timer,run=0,requested=false,paused=true,retry,expiry,hasStop=false;
 const tripKey='bgTrip:'+id;
 db.collection('riderStops').doc(id).onSnapshot({includeMetadataChanges:true},snap=>{
   closeScan();dest.replaceChildren();
   collect.hidden=true;
   if(!snap.exists||snap.metadata.fromCache){hasStop=false;return;}
   hasStop=true;const d=snap.data();
   total=Number(d.total);collect.hidden=!fresh||!Number.isFinite(total);
   el('due').textContent='Collect ₹'+total.toFixed(2);
   redraw();
   const pin=d.pin||BGRiderStop.pin(d);
   function line(tag,value,style=''){
     const node=document.createElement(tag);node.textContent=value;node.className=style;dest.append(node);return node;
   }
   line('h2',(d.name||'Customer')+' · #'+id.slice(-6));
   line('p',d.address||'Address unavailable • Call customer');
   if(d.landmark&&!d.address?.includes(d.landmark))line('p','Landmark • '+d.landmark);
   if(d.instructions)line('p',d.instructions,'note');
   for(const [label,value] of [['Call',d.phone],['Alternate',d.alternatePhone]]){
     const num=String(value||'').replace(/\D/g,'').replace(/^(?:91|0)(?=\d{10}$)/,'');
     if(/^\d{10}$/.test(num))line('a',label+' • '+num,'tel').href='tel:+91'+num;
   }
   function route(label,url){
     const a=line('a',label,'route');a.href=url;a.target='_blank';a.rel='noopener noreferrer';
   }
   if(pin){
     const {lat,lon}=pin;
     line('small','CUSTOMER DROP-OFF PIN');
     const map=line('iframe','');
     map.title='Customer delivery location';map.referrerPolicy='no-referrer';
     map.src='https://www.openstreetmap.org/export/embed.html?layer=mapnik&bbox='+[lon-.003,lat-.002,lon+.003,lat+.002].join(',')+'&marker='+lat+','+lon;
     route('Get directions to pin ↗','https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(lat+','+lon)+'&travelmode=driving');
   }else{
     line('p','No GPS pin available. Confirm the address by phone.','note');
     if(d.address)route('Search address ↗','https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(d.address+', India'));
   }
   if(!requested&&d.version!==2){
     requested=true;
     firebase.app().functions('us-central1').httpsCallable('riderRefreshStopV1')({id}).catch(()=>{});
   }
   if(session&&!paused)el('trip').hidden=false;
 },()=>{hasStop=false;dest.replaceChildren();collect.hidden=true;});
 const point=db.collection('riderLocations').doc(id);

 function end(message,clear=false){
   closeScan();run++;fresh=0;collect.hidden=true;el('trip').hidden=true;
   clearTimeout(retry);start.hidden=!session;stop.hidden=true;
   clearTimeout(timer);
   if(watch!==null)navigator.geolocation.clearWatch(watch);
   watch=null;stop.disabled=true;start.disabled=!session;
   state.textContent=message;
   if(clear&&session)point.set({session,at:firebase.firestore.FieldValue.serverTimestamp()}).catch(()=>{});
 }
 db.collection('riderJobs').doc(id).onSnapshot({includeMetadataChanges:true},snap=>{
   if(snap.metadata.fromCache)return;
   const job=snap.data();
   if(!job||session&&session!==job.session){session=null;return end('Assignment changed. Reopen your delivery link.');}
   session=job.session;
   clearTimeout(expiry);expiry=setTimeout(()=>{dest.replaceChildren();session=null;end('Assignment expired.');},Math.max(0,job.started.toMillis()+7200000-Date.now()));
   if(watch===null){
     try{paused=sessionStorage.getItem(tripKey)!==session}catch{}
     start.disabled=false;state.textContent='Assigned • Ready to leave';
     if(!paused)begin();
   }
 },()=>{session=null;end('Delivery ended or access unavailable. Check your login and assignment.');});
 function reconnect(){
   if(!session||paused||done)return;
   end('Reconnecting GPS…');
   retry=setTimeout(()=>{if(navigator.onLine!==false&&!paused&&session)begin()},4000);
 }
 setInterval(()=>{if(fresh&&Date.now()-fresh>55000)reconnect()},3000);
 function begin(){
   if(!session||watch!==null||done)return;
   clearTimeout(retry);
   paused=false;
   try{sessionStorage.setItem(tripKey,session)}catch{}
   start.hidden=true;stop.hidden=false;
   el('trip').hidden=!hasStop;
   if(Notification.permission!=='granted')return location.reload();
   navigator.wakeLock?.request('screen').catch(()=>{});
   if(!navigator.geolocation)return end('GPS unavailable.');
   const key=++run;
   last=0;start.disabled=true;stop.disabled=false;state.textContent='Finding GPS…';
   function locate(){
     if(run!==key)return;
     watch=navigator.geolocation.watchPosition(async pos=>{
       if(run!==key||Date.now()-last<12000||Date.now()-pos.timestamp>30000)return;
       last=Date.now();
       state.textContent='Sending GPS…';
       try{
         await point.set({session,fix:new Date(pos.timestamp),lat:pos.coords.latitude,lng:pos.coords.longitude,at:firebase.firestore.FieldValue.serverTimestamp()});
         if(run===key&&Notification.permission==='granted'&&Date.now()-pos.timestamp<55000){
           fresh=pos.timestamp;el('trip').hidden=!hasStop;collect.hidden=!Number.isFinite(total);state.textContent='Sharing • '+new Date().toLocaleTimeString();
         }
       }catch(err){if(run===key){if(err.code==='permission-denied')end('Check assignment and permissions.');else reconnect();}}
     },err=>{if(run===key){if(err.code===1)pause();else reconnect();}},{enableHighAccuracy:true,maximumAge:0,timeout:25000});
     timer=setTimeout(()=>{navigator.geolocation.clearWatch(watch);locate();},30000);
   }
   locate();
 };
 function pause(){
   paused=true;try{sessionStorage.removeItem(tripKey)}catch{}
   end('GPS paused. Tap Resume to share again.',true);start.textContent='Resume GPS';
 }
 start.onclick=begin;
 stop.onclick=pause;
 function resume(){if(session&&!paused&&!done&&watch===null&&navigator.onLine!==false)begin()}
 window.addEventListener('online',resume);
 window.addEventListener('pageshow',resume);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume()});
 window.addEventListener('pagehide',()=>end('Sharing paused.',true));
 window.addEventListener('offline',()=>end('Offline. GPS will resume when connected.',true));

 }
})().catch(()=>{document.querySelector('#state').textContent='Unable to connect. Check your account and refresh.'});