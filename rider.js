(async()=>{
 const state=document.querySelector('#state'),start=document.querySelector('#start'),stop=document.querySelector('#stop');
 const id=new URLSearchParams(location.search).get('job')||decodeURIComponent(location.hash.slice(1));
 const el=id=>document.getElementById(id);
 if(id.includes('/'))return state.textContent='Invalid link';
 for(const node of [start,stop,el('hint')])node.hidden=!id;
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
 if(!id){
   el('inbox').hidden=false;
   state.textContent='Connecting to dispatch…';
   async function register(push){
     try{
       let token='';
       if(push){
         if(await Notification.requestPermission()!=='granted')throw Error();
         const VAPID_KEY='BD8gsCB9m77XRsjC1n0sgdTCZM_s6a6pjXJhbuP3iYV0euXIiwmni9-duvE5snYKB_cmfUieX9FmgiF5oNxFABo';
         const reg=await navigator.serviceWorker.register('/sw.js?v=20261120-phase4-unified-app-shell-v1');
         token=await firebase.messaging().getToken({serviceWorkerRegistration:reg,vapidKey:VAPID_KEY});
         if(!token)throw Error();
       }
       await device.set({token});
       el('notice').textContent=phone+(token?' • Alerts enabled':' • Inbox connected');
       el('alerts').hidden=!!token;
     }catch{
       if(push)return register(false);
       el('notice').textContent='Registration failed. Refresh to retry.';
     }
   }
   el('alerts').onclick=()=>register(true);
   register(window.Notification?.permission==='granted');
   let jobs=[];
   function draw(){
     const active=jobs.filter(j=>Date.now()-j.started.toMillis()<7200000);
     state.textContent=active.length?active.length+' assigned • Tap to open':'Waiting for deliveries';
     el('jobs').replaceChildren();
     for(const j of active){
       const link=document.createElement('a');
       link.href='/rider.html?job='+encodeURIComponent(j.id);
       link.textContent='Order '+j.id.slice(-6)+' · '+j.started.toDate().toLocaleTimeString();
       el('jobs').append(link);
     }
   }
   const tick=setInterval(draw,30000);
   db.collection('riderJobs').where('phone','==',phone).onSnapshot({includeMetadataChanges:true},snap=>{
     if(snap.metadata.fromCache){jobs=[];draw();state.textContent='Reconnecting…';return;}
     jobs=snap.docs.map(d=>({id:d.id,...d.data()})).filter(j=>j.started).sort((a,b)=>b.started.toMillis()-a.started.toMillis());
     draw();
   },()=>{clearInterval(tick);el('jobs').replaceChildren();state.textContent='Inbox unavailable. Refresh to retry.';});
   return;
 }
 el('trip').hidden=false;
 const back=document.createElement('a');back.href='/rider.html';back.textContent='All deliveries';el('trip').append(back);
 window.onhashchange=()=>location.reload();
 const dest=el('destination');
 db.collection('riderStops').doc(id).onSnapshot({includeMetadataChanges:true},snap=>{
   dest.replaceChildren();
   if(!snap.exists||snap.metadata.fromCache)return;
   const d=snap.data();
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
   run++;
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
 start.onclick=()=>{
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
         if(run===key)state.textContent='Sharing • '+new Date().toLocaleTimeString();
       }catch{if(run===key)end('Sharing stopped. Check assignment and connection.');}
     },()=>{if(run===key)end('Check GPS permission and try again.',true);},{enableHighAccuracy:true,maximumAge:0,timeout:25000});
     timer=setTimeout(()=>{navigator.geolocation.clearWatch(watch);locate();},30000);
   }
   locate();
 };
 stop.onclick=()=>end('Sharing stopped.',true);
 window.addEventListener('pagehide',()=>end('Sharing paused.',true));
 window.addEventListener('offline',()=>end('Offline. Restart sharing when connected.',true));
})();