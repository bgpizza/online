(async()=>{
 const state=document.querySelector('#state'),start=document.querySelector('#start'),stop=document.querySelector('#stop');
 const id=decodeURIComponent(location.hash.slice(1));
 if(!id||id.includes('/'))return state.textContent='Open the link provided by the shop.';
 document.querySelector('h1').textContent='Delivery • '+id.slice(-6);
 await window.customerAuthReady;
 if(!window.auth?.currentUser?.phoneNumber){
   document.querySelector('a').hidden=false;
   state.textContent='After signing in, return here and refresh.';
   return;
 }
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