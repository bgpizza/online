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
 const profile=await account.get({source:'server'});
 if(!profile.data()?.active)return state.textContent='Ask Master to enable this rider account • '+phone;
 account.onSnapshot(s=>{if(!s.data()?.active)location.reload()});
 const alerts=el('alerts');
 state.textContent='Notifications and GPS are required to work. Location is shared only during an active trip.';
 alerts.hidden=false;
 async function enter(){
   alerts.disabled=true;
   try{
     if(!window.Notification||await Notification.requestPermission()!=='granted')throw Error();
     const VAPID_KEY='BD8gsCB9m77XRsjC1n0sgdTCZM_s6a6pjXJhbuP3iYV0euXIiwmni9-duvE5snYKB_cmfUieX9FmgiF5oNxFABo';
     const reg=await Promise.race([window.riderRegistration,new Promise(res=>setTimeout(()=>res(null),12000))]);
     if(!reg)throw Error('Restart Chrome and open the rider site again.');
     const token=await firebase.messaging().getToken({serviceWorkerRegistration:reg,vapidKey:VAPID_KEY});
     if(!token)throw Error();
     await device.set({token});
     await new Promise((ok,no)=>navigator.geolocation.getCurrentPosition(ok,no,{timeout:16000,maximumAge:0,enableHighAccuracy:true}));
     alerts.hidden=true;ready=true;
     el('notice').textContent=profile.data().name+' • '+phone;
     firebase.messaging().onMessage(p=>{if(['RIDER_DISPATCH','RIDER_UPCOMING'].includes(p.data?.type))reg.showNotification(p.data.type==='RIDER_UPCOMING'?'New order • Bake & Grill':'Delivery assigned • Bake & Grill',{body:'Open My deliveries',data:{url:'/rider/'}})});
     setInterval(()=>{if(Notification.permission!=='granted')location.reload()},4000);
     navigator.permissions?.query({name:'geolocation'}).then(p=>{p.onchange=()=>{if(p.state!=='granted')location.reload()}}).catch(()=>{});
     openWork();
   }catch(e){alerts.disabled=false;alerts.hidden=false;state.textContent=window.Notification?.permission!=='granted'?'Enable notifications in site settings and retry.':e.code===1||e.code===2||e.code===3?'Enable precise GPS and retry.':'Could not connect • '+(e.code||e.message||'Check notifications and GPS');}
 }
 alerts.onclick=enter;
 if(window.Notification?.permission==='granted'&&(await navigator.permissions?.query({name:'geolocation'}).catch(()=>null))?.state==='granted')enter();
 function openWork(){
 if(!id){
   el('inbox').hidden=false;
   offLedger=RiderLedger(el('ledger'),phone);
   el('refreshInbox').onclick=()=>location.reload();
   let jobs=[],upcoming=[];
   db.collection('riderUpcoming').where('phone','==',phone).onSnapshot({includeMetadataChanges:true},s=>{
     upcoming=s.metadata.fromCache?[]:s.docs.map(d=>({id:d.id,...d.data()}));
     draw();
   },()=>{upcoming=[];draw()});
   function draw(){
     const active=jobs.filter(j=>Date.now()-j.started.toMillis()<7200000);
     const pending=upcoming.filter(o=>!active.some(j=>j.id===o.id));
     state.textContent=active.length?active.length+' assigned • Tap to open':pending.length?'Waiting for dispatch':'Connected • Waiting for orders';
     const queue=el('upcoming');queue.replaceChildren();
     for(const o of pending){
       const row=document.createElement('section');
       row.textContent='Order #'+o.id.slice(-6)+' • '+o.status+' — opens at Out for Delivery';
       queue.append(row);
     }
     el('jobs').replaceChildren();
     for(const j of active){
       const link=document.createElement('a');
       link.href='/rider/?job='+encodeURIComponent(j.id);
       link.textContent='Order '+j.id.slice(-6)+' · '+j.started.toDate().toLocaleTimeString();
       el('jobs').append(link);
     }
   }
   const tick=setInterval(draw,30000);
   db.collection('riderJobs').where('phone','==',phone).onSnapshot({includeMetadataChanges:true},snap=>{
     if(snap.metadata.fromCache){jobs=[];upcoming=[];draw();state.textContent='Reconnecting…';return;}
     jobs=snap.docs.map(d=>({id:d.id,...d.data()})).filter(j=>j.started).sort((a,b)=>b.started.toMillis()-a.started.toMillis());
     draw();
   },()=>{clearInterval(tick);el('jobs').replaceChildren();state.textContent='Inbox unavailable. Refresh to retry.';});
   return;
 }

 start.hidden=stop.hidden=el('hint').hidden=false;
 let total,method='',upi='',fresh=0,done=false;
 const finish=el('finish'),collect=el('collect');
 const dest=el('destination');
 el('online').disabled=true;
 db.doc('dispatchConfig/payment').onSnapshot({includeMetadataChanges:true},s=>{
   if(s.metadata.fromCache){closeScan();upi='';el('online').disabled=true;el('payment').hidden=true;if(method==='online')finish.hidden=true;return}
   el('online').disabled=false;
   upi=s.data()?.upi||'8240266267@okbizaxis';
   if(method==='online')choose('online');
 });
 const scan=el('scan');
 function closeScan(){if(scan.open)scan.close()}
 function choose(value,show=false){
   if(!show)closeScan();
   method=value;
   for(const key of ['cash','online'])el(key).classList.toggle('selected',method===key);
   el('payment').hidden=method!=='online';finish.hidden=true;
   if(method==='online'){
     if(!upi||!Number.isFinite(total)||total<=0){el('payee').textContent='Waiting for shop UPI ID…';return}
     const payload='upi://pay?pa='+encodeURIComponent(upi)+'&pn=Bake%20%26%20Grill&am='+total.toFixed(2)+'&cu=INR';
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
       el('scanAmount').textContent='₹'+total.toFixed(2);
       el('scanUpi').textContent=upi;
       scan.showModal();
     }
     el('payee').textContent='Bake & Grill • '+upi+' • ₹'+total.toFixed(2);
   }
   finish.hidden=false;finish.textContent=(method==='cash'?'Cash received':'UPI credit checked')+' • Complete delivery';
 }
 for(const key of ['cash','online'])el(key).onclick=()=>choose(key,key==='online');
 finish.onclick=async()=>{
   if(!method||!fresh||Date.now()-fresh>55000||Notification.permission!=='granted')return alert('Wait for fresh GPS and alerts.');
   if(!confirm('Confirm ₹'+total.toFixed(2)+' received by '+method+' and order delivered?'))return;
   finish.disabled=true;
   try{
     await firebase.app().functions('us-central1').httpsCallable('finishRiderDeliveryV1')({id,method,session,amount:total,upi});
     done=true;end('Delivered');location.replace('/rider/');
   }catch(e){alert(e.message||'Refresh and check the delivery before retrying.');finish.disabled=false;}
 };
 db.collection('riderStops').doc(id).onSnapshot({includeMetadataChanges:true},snap=>{
   closeScan();dest.replaceChildren();
   collect.hidden=true;
   if(!snap.exists||snap.metadata.fromCache)return;
   const d=snap.data();
   total=Number(d.total);collect.hidden=!Number.isFinite(total);
   el('due').textContent='Collect ₹'+total.toFixed(2);
   if(method)choose(method);
   dest.textContent=d.address+' • Order total ₹'+d.total;
   function add(title,href){
     const link=document.createElement('a');link.href=href;link.textContent=title;link.target='_blank';link.rel='noopener noreferrer';dest.append(link);
   }
   if(/^\d{10}$/.test(d.phone))add('Call customer','tel:+91'+d.phone);
   if(/^https:\/\/(?:www\.|maps\.)?google\.com\/maps[/?]/i.test(d.map))add('Directions',d.map);
   else if(d.address)add('Directions','https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(d.address));
 },()=>dest.replaceChildren());
 const point=db.collection('riderLocations').doc(id);
 let session,watch=null,last=0,timer,run=0;
 function end(message,clear=false){
   closeScan();run++;fresh=0;el('trip').hidden=true;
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
   setTimeout(()=>{dest.replaceChildren();session=null;end('Assignment expired.');},Math.max(0,job.started.toMillis()+7200000-Date.now()));
   if(watch===null){start.disabled=false;state.textContent='Assigned • Ready to leave';}
 },()=>{session=null;end('Delivery ended or access unavailable. Check your login and assignment.');});
 setInterval(()=>{if(fresh&&Date.now()-fresh>55000)end('GPS paused. Restart sharing.',true)},3000);
 start.onclick=()=>{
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
           fresh=pos.timestamp;el('trip').hidden=false;state.textContent='Sharing • '+new Date().toLocaleTimeString();
         }
       }catch{if(run===key)end('Sharing stopped. Check assignment and connection.');}
     },()=>{if(run===key)end('Check GPS permission and try again.',true);},{enableHighAccuracy:true,maximumAge:0,timeout:25000});
     timer=setTimeout(()=>{navigator.geolocation.clearWatch(watch);locate();},30000);
   }
   locate();
 };
 stop.onclick=()=>end('Sharing stopped.',true);
 window.addEventListener('pagehide',()=>end('Sharing paused.',true));
 window.addEventListener('offline',()=>end('Offline. Restart sharing when connected.',true));

 }
})().catch(()=>{document.querySelector('#state').textContent='Unable to connect. Check your account and refresh.'});