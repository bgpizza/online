(async()=>{
 const {tr,ring}=BGUI;
 const directionsURL=pin=>'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(pin.lat+','+pin.lon)+'&travelmode=driving';
 const state=document.querySelector('#state'),start=document.querySelector('#start'),stop=document.querySelector('#stop');
 const id=new URLSearchParams(location.search).get('job')||decodeURIComponent(location.hash.slice(1));
 const el=id=>document.getElementById(id);
 if(id.includes('/'))return state.textContent='Invalid link';
 el('back').hidden=!id;
 document.querySelector('h1').textContent=id?'Delivery • '+id.slice(-6):'My deliveries';
 await window.riderAuthReady;
 if(!window.auth||!window.db){state.textContent=tr('Could not connect. Refresh to retry.','সংযোগ হয়নি। রিফ্রেশ করুন।');return}
 const exitRider=async()=>{
   if(!confirm(tr('Sign out of BG Rider?','লগ আউট করবেন?')))return;
   await auth.signOut();location.replace('/rider/');
 };
 el('logoutRider').onclick=el('switchRider').onclick=exitRider;
 if(!auth.currentUser?.phoneNumber){
   el('back').hidden=true;
   document.querySelector('h1').textContent=tr('Rider sign in','রাইডার লগইন');
   state.textContent=tr('Access your deliveries and wallet','ডেলিভারি ও হিসাব দেখুন');
   const form=el('riderLogin'),mobile=el('mobile'),otp=el('otp'),msg=el('loginMsg'),send=el('sendCode'),edit=el('changeNumber'),resend=el('resend');
   form.hidden=false;
   let pending=null,busy=false,until=0,clock;
   function update(){
     const seconds=Math.max(0,Math.ceil((until-Date.now())/1000));
     mobile.readOnly=!!pending||busy;otp.readOnly=busy;
     edit.hidden=resend.hidden=el('otpStep').hidden=!pending;
     edit.disabled=busy;resend.disabled=busy||!!seconds;send.disabled=busy||(!pending&&!!seconds);
     const again=tr('Resend','আবার পাঠান')+(seconds?' · '+seconds+'s':'');
     resend.textContent=again;
     send.textContent=busy?tr('Please wait…','অপেক্ষা করুন…'):pending?tr('Verify & sign in','যাচাই করে লগইন'):seconds?again:tr('Send OTP','OTP পাঠান');
     if(!seconds)clearInterval(clock);
   }
   edit.onclick=()=>{pending=null;otp.value='';msg.textContent='';update();mobile.focus()};
   async function submit(retry){
     if(busy)return;
     const number=mobile.value.replace(/\D/g,'').replace(/^(?:91|0)(?=\d{10}$)/,'');
     const verify=pending&&!retry;
     if(!/^[6-9]\d{9}$/.test(number)){msg.textContent=tr('Enter a valid mobile number.','সঠিক নম্বর দিন।');return}
     if(verify&&!/^\d{6}$/.test(otp.value)){msg.textContent=tr('Enter the six-digit OTP.','৬ সংখ্যার OTP দিন।');return}
     if(!verify&&Date.now()<until)return;
     busy=true;msg.textContent='';update();
     let captcha;
     try{
       if(verify){await pending.confirm(otp.value);location.reload();return}
       captcha=new firebase.auth.RecaptchaVerifier('riderCaptcha',{size:'invisible'},window.riderApp);
       pending=await auth.signInWithPhoneNumber('+91'+number,captcha);
       until=Date.now()+45000;clearInterval(clock);clock=setInterval(update,1000);
       otp.value='';msg.textContent=tr('OTP sent by SMS.','SMS-এ OTP পাঠানো হয়েছে।');
     }catch(err){
       msg.textContent=err.code==='auth/too-many-requests'?tr('Too many attempts. Try later.','কিছুক্ষণ পরে চেষ্টা করুন।'):verify?tr('Check the OTP or request another.','OTP যাচাই করুন বা আবার পাঠান।'):tr('SMS failed. Check your connection and retry.','SMS যায়নি। সংযোগ দেখে আবার চেষ্টা করুন।');
     }finally{
       captcha?.clear();busy=false;update();if(pending)otp.focus();
     }
   }
   form.onsubmit=e=>{e.preventDefault();submit(false)};
   resend.onclick=()=>submit(true);
   return;
 }
 let qrTask;
 function loadQR(){
   if(typeof RiderQR==='function')return Promise.resolve();
   if(!qrTask)qrTask=new Promise((resolve,reject)=>{
     const script=document.createElement('script');
     script.src='/rider-qr.js?v=1';script.onload=()=>typeof RiderQR==='function'?resolve():reject(Error());
     script.onerror=reject;document.head.append(script);
   }).catch(err=>{qrTask=null;throw err});
   return qrTask;
 }
 const phone=auth.currentUser.phoneNumber;
 const prefix='bgPending44:'+auth.currentUser.uid+':',pendingBox=el('syncQueue');
 const sending=new Set(),notes=new Map(),backoff=new Map();
 let tripResult=null;
 function queued(key){
   try{return JSON.parse(localStorage.getItem(key))}catch{return null}
 }
 function entries(){
   try{return Object.keys(localStorage).filter(k=>k.startsWith(prefix)).map(queued).filter(x=>x?.attempt&&x.id)}catch{return []}
 }
 function renderQueue(){
   const list=entries();pendingBox.hidden=!list.length;pendingBox.replaceChildren();
   for(const p of list){
     const row=document.createElement('p'),again=document.createElement('button');
     row.textContent='#'+p.id.slice(-6)+' · ₹'+p.amount+' · '+(notes.get(p.attempt)||(p.review?tr('Review with Master','দোকানে মিলিয়ে নিন'):tr('Saved on device · Not synced','ফোনে সেভ হয়েছে · সিঙ্ক বাকি')));
     again.textContent=tr('Retry sync','আবার সিঙ্ক করুন');again.disabled=sending.has(p.attempt);
     again.onclick=()=>syncOne(p,true);pendingBox.append(row,again);
     if(p.review){
       const remove=document.createElement('button');
       remove.textContent=tr('Clear after shop review','দোকানে মিলিয়ে সরান');
       remove.onclick=()=>{
         if(!sending.has(p.attempt)&&queued(prefix+p.id)?.attempt===p.attempt&&confirm(tr('Remove this local request? Check the receipt with Master first.','Master-এর হিসাব মিলিয়েছেন? ফোন থেকে অনুরোধটি সরাবেন?'))){
           localStorage.removeItem(prefix+p.id);renderQueue();
         }
       };
       pendingBox.append(remove);
     }
   }
 }
 async function syncOne(p,manual=false){
   if(!ready||navigator.onLine===false||sending.has(p.attempt)||!auth.currentUser||auth.currentUser.phoneNumber!==phone)return;
   if(queued(prefix+p.id)?.attempt!==p.attempt)return;
   if(!manual&&Date.now()<(backoff.get(p.attempt)?.next||0))return;
   if(!manual&&p.review)return; // Only retry a rejected collection after review.
   if(!manual&&Date.now()-p.saved>7200000){
     if(notes.get(p.attempt)===tr('Check with Master before retrying','আবার চেষ্টা করার আগে দোকানে মিলিয়ে নিন'))return;
     notes.set(p.attempt,tr('Check with Master before retrying','আবার চেষ্টা করার আগে দোকানে মিলিয়ে নিন'));renderQueue();return;
   }
   sending.add(p.attempt);notes.set(p.attempt,tr('Syncing…','সিঙ্ক হচ্ছে…'));renderQueue();
   try{
     const {data}=await window.riderApp.functions('us-central1').httpsCallable('finishRiderDeliveryV1',{timeout:18000})(p);
     if(!data?.ok)throw Error('No confirmation');
     if(queued(prefix+p.id)?.attempt===p.attempt)localStorage.removeItem(prefix+p.id);
     notes.delete(p.attempt);backoff.delete(p.attempt);
     tripResult?.(p);
   }catch(err){
     if(['functions/failed-precondition','functions/invalid-argument','functions/permission-denied'].includes(err.code)){
       const gps=err.message?.includes('fresh GPS');
       if(!gps&&queued(prefix+p.id)?.attempt===p.attempt)localStorage.setItem(prefix+p.id,JSON.stringify({...p,review:true}));
       notes.set(p.attempt,gps?tr('Open order and resume GPS','অর্ডার খুলে GPS চালু করুন'):tr('Check with Master · ','দোকানে জানান · ')+err.message);
     }else{
       const delay=Math.min(60000,2*(backoff.get(p.attempt)?.delay||2500));
       backoff.set(p.attempt,{delay,next:Date.now()+delay});
       notes.set(p.attempt,tr('Not confirmed · Auto retry in ~','সিঙ্ক বাকি · আবার চেষ্টা ~')+(delay/1000)+tr('s',' সেকেন্ড'));
     }
   }finally{sending.delete(p.attempt);renderQueue()}
 }
 function flush(){if(ready&&navigator.onLine!==false&&!document.hidden)for(const item of entries())syncOne(item)}
 const device=db.collection('riderDevices').doc(phone);
 auth.onAuthStateChanged(u=>{if(u?.phoneNumber!==phone)location.reload();});

 const account=db.collection('riderAccounts').doc(phone);
 let ready=false;
 // Start live reads during device registration. Keep the inbox gated until both permissions pass.
 const feeds=new Map();
 function inboxQuery(name){
   const q=db.collection(name);
   return name==='riderUpcoming'?q.where('phone','in',[phone,'OPEN']):q.where('phone','==',phone);
 }
 function warmInbox(){
   if(id||feeds.size)return;
   for(const name of ['riderJobs','riderUpcoming']){
     const entry={};feeds.set(name,entry);
     function receive(ok,value){
       if(entry.handlers)entry.handlers[ok?0:1](value);
       else entry.last=[ok,value];
     }
     entry.stop=inboxQuery(name).onSnapshot({includeMetadataChanges:true},s=>receive(true,s),err=>receive(false,err));
   }
 }
 function connect(name,onData,onError){
   const entry=feeds.get(name);
   entry.handlers=[onData,onError];
   if(entry.last){
     const [ok,value]=entry.last;delete entry.last;
     (ok?onData:onError)(value);
   }
 }
 let pushTask;
 function notifications(){
   if(!pushTask)pushTask=(async()=>{
     const VAPID_KEY='BD8gsCB9m77XRsjC1n0sgdTCZM_s6a6pjXJhbuP3iYV0euXIiwmni9-duvE5snYKB_cmfUieX9FmgiF5oNxFABo';
     const reg=await Promise.race([window.riderRegistration,new Promise(res=>setTimeout(()=>res(null),12000))]);
     if(!reg)throw Error('Restart Chrome and open the rider site again.');

     const token=await window.riderApp.messaging().getToken({serviceWorkerRegistration:reg,vapidKey:VAPID_KEY});
     if(!token)throw Error();

     return {reg,token};
   })().catch(err=>{pushTask=null;throw err});
   return pushTask;
 }
 const gpsPermission=navigator.permissions?.query({name:'geolocation'}).catch(()=>null);
 el('switchRider').hidden=false;
 let profile,profileReady=false,refreshDuty=()=>{};
 const verified=new Promise((resolve,reject)=>{
   const warning=setTimeout(()=>{if(!profileReady)state.textContent=tr('Still connecting. Check internet and refresh.','সংযোগ হচ্ছে। ইন্টারনেট দেখে রিফ্রেশ করুন।')},10000);
   account.onSnapshot({includeMetadataChanges:true},snap=>{
     if(snap.metadata.fromCache)return;
     if(profileReady&&!snap.data()?.active){location.reload();return}
     clearTimeout(warning);profile=snap;profileReady=true;refreshDuty();resolve(snap);
   },err=>{clearTimeout(warning);if(profileReady)location.reload();else reject(err)});
 });
 if(window.Notification?.permission==='granted'){
   notifications().catch(()=>{});
   if(!id)warmInbox();
 }
 function stopFeeds(){for(const feed of feeds.values())feed.stop();feeds.clear()}
 try{await verified}catch{stopFeeds();state.textContent=tr('Could not check rider account. Refresh to retry.','অ্যাকাউন্ট যাচাই হয়নি। রিফ্রেশ করুন।');return}
 if(profile.data()?.active)el('switchRider').hidden=true;
 if(!profile.data()?.active){stopFeeds();state.textContent='Ask Master to enable this rider account • '+phone;return}
 const alerts=el('alerts');
 state.textContent=tr('Notifications and GPS are required to work. Location is shared only during an active trip.','নোটিফিকেশন ও GPS চালু করুন। শুধু চলতি ডেলিভারির সময় অবস্থান শেয়ার হবে।');
 alerts.hidden=false;
 async function enter(){
   alerts.disabled=true;
   try{
     if(!window.Notification||(Notification.permission!=='granted'&&await Notification.requestPermission()!=='granted'))throw Error();
     warmInbox();
     const {reg,token}=await notifications();
     const register=async()=>{
     let known;try{known=sessionStorage.getItem('bgRegistered:'+phone)}catch{}
     if(known!==token||!id){
       if(known===token){device.set({token}).catch(()=>{el('network').hidden=false;el('network').textContent='Push registration failed • Refresh to retry'});return;}
       await device.set({token});
       try{sessionStorage.setItem('bgRegistered:'+phone,token)}catch{}
     }
     };
     const gps=await gpsPermission;
     await Promise.all([register(),gps?.state==='granted'?Promise.resolve():new Promise((ok,no)=>navigator.geolocation.getCurrentPosition(ok,no,{timeout:16000,maximumAge:45000,enableHighAccuracy:true}))]);
     alerts.hidden=true;ready=true;
     el('notice').textContent=profile.data().name||'Delivery partner';
     window.riderApp.messaging().onMessage(p=>{if(['RIDER_DISPATCH','RIDER_UPCOMING','RIDER_READY'].includes(p.data?.type)){ring();reg.showNotification(p.data.type==='RIDER_READY'?'Ready for pickup • Bake & Grill':p.data.type==='RIDER_UPCOMING'?'New order • Bake & Grill':'Delivery assigned • Bake & Grill',{body:'Open My deliveries',icon:'/rider/scooter-192.png',data:{url:'/rider/'}})}});
     setInterval(()=>{if(Notification.permission!=='granted')location.reload()},4000);
     navigator.permissions?.query({name:'geolocation'}).then(p=>{p.onchange=()=>{if(p.state!=='granted')location.reload()}}).catch(()=>{});
     renderQueue();openWork();flush();
     window.addEventListener('online',()=>{backoff.clear();flush()});
     document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!pendingBox.hidden)flush()});
     window.addEventListener('storage',e=>{if(e.key?.startsWith(prefix))renderQueue()});
     setInterval(()=>{if(!pendingBox.hidden)flush()},5000);
    }catch(e){stopFeeds();pushTask=null;alerts.disabled=false;alerts.hidden=false;state.textContent=window.Notification?.permission!=='granted'?'Enable notifications in site settings and retry.':e.code===1||e.code===2||e.code===3?'Enable precise GPS and retry.':'Could not connect • '+(e.code||e.message||'Check notifications and GPS');}
 }
 alerts.onclick=enter;
 if(window.Notification?.permission==='granted'&&(await gpsPermission)?.state==='granted')enter();
 function openWork(){
 if(id){
   const home='/rider/';
   el('back').href=home;
   el('back').hidden=false;
   return openTrip(id,()=>location.replace(home));
 }
 {
   let leave=null;
   const ui=BGUI.setup(phone,account,profile.data());
   let advancing=false;
   function closeTrip(){
     if(!leave)return;
     leave();leave=null;
     el('inbox').hidden=false;el('duty').hidden=false;el('back').hidden=true;
     ui.show(1);draw();
   }
   window.addEventListener('popstate',()=>{if(new URLSearchParams(location.search).has('job'))location.reload();else closeTrip()});
   el('inbox').hidden=false;
   const cards=new Map();
   let renderFrame;
   function scheduleRender(){
     if(!renderFrame)renderFrame=requestAnimationFrame(()=>{renderFrame=null;if(!leave)ui.render()});
   }
   function card(j){
     const link=document.createElement('a');
     link.href='/rider/?job='+encodeURIComponent(j.id);
     const item=document.createElement('div'),actions=document.createElement('div');
     actions.className='callRow';item.append(link,actions);
     item.started=j.started.toMillis();item.orderKey=j.id;
     link.onpointerdown=()=>{if(item.stopData?.pin)window.BGGoogle?.ready().catch(()=>{})};
     link.onclick=e=>{
       if(e.ctrlKey||e.metaKey)return;
       e.preventDefault();if(leave)return;
       try{sessionStorage.setItem('bgTrip:'+j.id,j.session)}catch{}
       if(advancing)history.replaceState({},'',link.href);
       else history.pushState({},'',link.href);
       el('inbox').hidden=true;el('duty').hidden=true;el('back').hidden=false;
       el('back').onclick=e=>{e.preventDefault();history.back()};
       document.querySelector('h1').textContent=tr('Delivery','ডেলিভারি')+' #'+j.id.slice(-6);
       window.scrollTo(0,0);
       if(item.payFocus){
         item.payFocus=false;
         const panel=el('collect');
         const observer=new MutationObserver(()=>{
           if(!panel.hidden&&!el('trip').hidden){
             observer.disconnect();panel.scrollIntoView({block:'start'});
           }else if(!el('inbox').hidden)observer.disconnect();
         });
         for(const n of [panel,el('trip'),el('inbox')])observer.observe(n,{attributes:true,attributeFilter:['hidden']});
         setTimeout(()=>observer.disconnect(),25000);
       }
       leave=openTrip(j.id,()=>{
         const next=el('autoNext').checked&&[...el('jobs').children].find(n=>n.orderKey!==j.id&&Date.now()-n.started<7200000);
         if(!next)return history.back();
         closeTrip();
         if(!next.isConnected)return history.back();
         advancing=true;
         try{next.querySelector('a').click()}finally{advancing=false}
       },!!item.navigate);item.navigate=false;
     };
     link.innerHTML='<span class="initial"></span><span class="who"><strong></strong><span class="meta"><b></b><time></time></span><span class="area"></span><span class="stage">'+tr('On the way','পথে')+'</span><span class="estimate"></span><span class="seq"></span></span><span class="go" aria-hidden="true">›</span>';
     const text=(key,value)=>link.querySelector(key).textContent=value;
     text('b','#'+j.id.slice(-6));
     text('time',j.started.toDate().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'}));
     function fill(d){
       item.stopData={...d,pin:d.pin||BGRiderStop.pin(d)};
       actions.replaceChildren();
       const call=String(d.phone||'').replace(/\D/g,'').slice(-10);
       const quick=(label,url)=>{
         const a=document.createElement('a');a.textContent=label;a.href=url;a.className='quick';
         if(url.startsWith('https:')){a.target='_blank';a.rel='noopener noreferrer'}
         actions.append(a);
       };
       if(call.length===10){quick(tr('Call','ফোন'),'tel:+91'+call);quick('WhatsApp','https://wa.me/91'+call)}
       if(item.stopData.pin){
         quick(tr('Directions','দিকনির্দেশ'),directionsURL(item.stopData.pin));
         const nav=document.createElement('button');nav.type='button';nav.className='quick';
         nav.textContent=tr('Navigate','রাস্তা');
         nav.onclick=()=>{item.navigate=true;link.click()};
         actions.append(nav);
       }
       actions.hidden=!actions.children.length;
       const name=String(d.name||'').trim();
       text('strong',name||'Order #'+j.id.slice(-6));
       text('.initial',name?name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase():'•');
       text('.area',[d.address,d.landmark].filter(Boolean).join(' · ')||tr('Open delivery','ডেলিভারি খুলুন'));
     }
     fill({});
     let asked=false;
     const off=db.collection('riderStops').doc(j.id).onSnapshot({includeMetadataChanges:true},s=>{
       if(s.metadata.fromCache)return;
       const d=s.data()||{};fill(d);scheduleRender();
       if(!asked&&!d.name&&d.version!==2){
         asked=true;
         window.riderApp.functions('us-central1').httpsCallable('riderRefreshStopV1')({id:j.id}).catch(()=>{});
       }
     },()=>{fill({});ui.render()});
     return {link:item,off,session:j.session};
   }
   el('refreshInbox').onclick=async()=>{
     const button=el('refreshInbox');button.disabled=true;
     try{
       const [live,next]=await Promise.all(['riderJobs','riderUpcoming'].map(n=>inboxQuery(n).get({source:'server'})));
       jobs=live.docs.map(d=>({id:d.id,...d.data()})).filter(j=>j.started).sort((a,b)=>b.started.toMillis()-a.started.toMillis());
       upcoming=next.docs.map(d=>({id:d.id,...d.data()}));draw();
     }catch{state.textContent='Could not refresh • Check connection'}finally{button.disabled=false}
   };
   let jobs=[],upcoming=[],pickupBusy='',opening=null;
   function openPickup(){
     if(!opening||leave)return;
     const card=cards.get(opening.id);
     if(card&&card.session===opening.session){
       opening=null;card.link.querySelector('a').click();
     }
   }
   async function depart(o){
     if(pickupBusy||leave||!confirm(tr('Picked up #','অর্ডার #')+o.id.slice(-6)+tr('? Start delivery and share GPS?',' নিয়েছেন? ডেলিভারি ও GPS চালু করবেন?')))return;
     pickupBusy=o.id;draw();
     try{
       const {data}=await window.riderApp.functions('us-central1').httpsCallable('riderPickupV1')({id:o.id,assignment:o.assignment||''});
       if(!leave&&data.session){opening={id:o.id,session:data.session};openPickup()}
     }catch(e){alert(e.message||tr('Refresh your orders','অর্ডার রিফ্রেশ করুন'))}
     finally{pickupBusy='';draw()}
   }
   refreshDuty=()=>{if(!leave)draw()};
   connect('riderUpcoming',s=>{
     upcoming=s.metadata.fromCache?[]:s.docs.map(d=>({id:d.id,...d.data()}));
     draw();
   },()=>{upcoming=[];draw()});
   function draw(){
     const active=jobs.filter(j=>Date.now()-j.started.toMillis()<7200000);
     const pending=upcoming.filter(o=>o.status==='READY'&&(o.phone!=='OPEN'||profile.data().onDuty!==false)&&!active.some(j=>j.id===o.id));
     if(!leave)state.textContent=pending.length?pending.length+tr(' ready for pickup','টি পিকআপের জন্য প্রস্তুত'):active.length?active.length+tr(' out for delivery','টি ডেলিভারি চলছে'):tr('Connected • Waiting for orders','সংযুক্ত • অর্ডারের অপেক্ষা');
     const queue=el('upcoming');
     const signature=JSON.stringify([pickupBusy,pending.map(o=>[o.id,o.phone,o.assignment,o.name,o.total,o.discountPaise,!!o.ackAt])]);
     if(queue.dataset.rendered!==signature){
     queue.dataset.rendered=signature;queue.replaceChildren();
     for(const o of pending){
       const row=document.createElement('section');
       const title=document.createElement('strong'),info=document.createElement('p'),go=document.createElement('button');
       title.textContent=(o.name||tr('Customer','কাস্টমার'))+' · #'+o.id.slice(-6);
       info.textContent=tr('Ready for pickup','পিকআপের জন্য প্রস্তুত')+(o.total!=null?' · ₹'+o.total: o.total===null?' · Check bill with shop':'');
       if(o.discountPaise>0)info.textContent+=tr(' · Discount included ₹',' · ছাড় অন্তর্ভুক্ত ₹')+(o.discountPaise/100).toFixed(2);
       if(o.phone==='OPEN'){
         row.className='offer';title.textContent=tr('New pickup','নতুন অর্ডার')+' · #'+o.id.slice(-6);
         info.textContent=tr('Bake & Grill · ','বেক অ্যান্ড গ্রিল · ')+info.textContent;go.className='primary';go.disabled=!!pickupBusy||o.total===null;
         go.textContent=pickupBusy===o.id?tr('Accepting…','নেওয়া হচ্ছে…'):tr('Accept order','অর্ডার নিন');
         go.onclick=async()=>{
           if(pickupBusy||leave)return;
           pickupBusy=o.id;draw();
           try{
             await window.riderApp.functions('us-central1').httpsCallable('riderPickupV1')({id:o.id,assignment:o.assignment,action:'accept'});
           }catch(err){
             alert(err.code==='functions/failed-precondition'?tr('Order taken or unavailable','অর্ডারটি আর খালি নেই'):err.message||'Retry');
           }finally{pickupBusy='';draw()}
         };
         row.append(title,info,go);queue.append(row);continue;
       }
       go.className='primary';go.disabled=!!pickupBusy||o.total===null;
       go.textContent=pickupBusy===o.id?tr('Starting…','শুরু হচ্ছে…'):tr('Out for Delivery','ডেলিভারি শুরু করুন');
       go.onclick=()=>depart(o);
       const ack=document.createElement('button');ack.className='ack';
       ack.textContent=o.ackAt?tr('✓ Accepted','✓ অর্ডার নিয়েছেন'):tr('Confirm receipt of order','অর্ডার দেখেছি');
       ack.disabled=!!o.ackAt;
       ack.onclick=async()=>{
         ack.disabled=true;
         try{await window.riderApp.functions('us-central1').httpsCallable('riderPickupV1')({id:o.id,assignment:o.assignment||'',action:'ack'})}
         catch(err){ack.disabled=false;alert(err.message||'Retry')}
       };
       row.append(title,info,ack,go);
       queue.append(row);
     }
     }
     ui.offer?.(pending,pickupBusy,!!leave);
     el('count').textContent=active.length+pending.length;
     for(const [key,c] of cards)if(!active.some(j=>j.id===key&&j.session===c.session)){
       c.off();c.link.remove();cards.delete(key);
     }
     const list=el('jobs');
     active.forEach((j,i)=>{
       if(!cards.has(j.id))cards.set(j.id,card(j));
       const link=cards.get(j.id).link;
       if(link.parentNode!==list)list.append(link);
     });
     if(!leave)ui.render();openPickup();
     el('empty').hidden=active.length>0||pending.length>0;
   }
   const tick=setInterval(()=>{
     if(!document.hidden&&!leave&&jobs.length)draw();
   },30000);
   document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!leave)draw()});
   connect('riderJobs',snap=>{
     if(snap.metadata.fromCache){jobs=[];draw();if(!leave)state.textContent=tr('Reconnecting…','সংযোগ হচ্ছে…');return;}
     el('loadingCards').hidden=true;
     jobs=snap.docs.map(d=>({id:d.id,...d.data()})).filter(j=>j.started).sort((a,b)=>b.started.toMillis()-a.started.toMillis());
     draw();
   },()=>{clearInterval(tick);el('loadingCards').hidden=true;jobs=[];draw();state.textContent='Inbox unavailable. Refresh to retry.';});
   return;
 }

 }
 function openTrip(id,returnList,navWanted=false){
 const events=new AbortController();
 let wake,disposed=false,accuracyM=null;
 const health=el('tripHealth');
 let localFix=null,confirmedAt=0;
 function healthUpdate(){
   if(!health||disposed)return;
   health.hidden=paused||!session||done;
   if(health.hidden)return;
   const now=Date.now(),offline=navigator.onLine===false;
   const since=t=>Math.floor(Math.max(0,now-t)/1000);
   const age=fresh?since(fresh):Infinity;
   const lost=!localFix||since(localFix.time)>35;
   const weak=accuracyM==null||accuracyM>50;
   const signal=offline||age>45?'lost':lost||weak?'weak':'good';
   if(health.dataset)health.dataset.signal=signal;
   const status=offline?tr('Offline','অফলাইন'):lost?tr('Finding GPS','GPS খোঁজা হচ্ছে'):age>45?tr('Waiting for sync','সিঙ্কের অপেক্ষা'):weak?tr('Weak GPS','দুর্বল GPS'):tr('GPS live','GPS চালু');
   const accuracy=lost||accuracyM==null?'—':'±'+accuracyM+tr(' m',' মি');
   const sync=confirmedAt?tr('Last sync ','শেষ সিঙ্ক ')+since(confirmedAt)+tr('s ago',' সেকেন্ড আগে'):tr('Not synced yet','সিঙ্ক বাকি');
   const hint=offline?tr('Will reconnect automatically','ইন্টারনেট ফিরলে আবার চালু হবে'):lost||weak?tr('Enable precise location · Move outdoors','সঠিক লোকেশন চালু করে খোলা জায়গায় যান'):wake&&!wake.released?tr('Screen awake','স্ক্রিন চালু'):tr('Keep screen on','স্ক্রিন চালু রাখুন');
   el('gpsStatus').textContent=status;el('gpsPrecision').textContent=accuracy;
   el('gpsSync').textContent=sync;el('gpsAdvice').textContent=hint;
 }
 function keepAwake(){
   if(!document.hidden&&!wake&&navigator.wakeLock)navigator.wakeLock.request('screen').then(w=>{
     if(disposed||paused||done||document.hidden){w.release();return}
     wake=w;healthUpdate();w.addEventListener('release',()=>{if(wake===w){wake=null;healthUpdate()}});
   }).catch(()=>{});
 }
 const listen=(target,type,fn)=>target.addEventListener(type,fn,{signal:events.signal});
 state.textContent=tr('Opening delivery…','ডেলিভারি খুলছে…');
 start.disabled=true;start.hidden=stop.hidden=el('hint').hidden=false;
 stop.disabled=true;el('cashInput').value='';
 el('trip').hidden=el('collect').hidden=true;
 for(const key of ['cash','online','split'])el(key).classList.toggle('selected',false);
 let total,method='',upi='',fresh=0,done=false;
 const finish=el('finish'),collect=el('collect');
 const dest=el('destination');

 const activeBar=document.createElement('div');activeBar.id='activeBar';
 el('trip').before(activeBar);activeBar.append(el('back'),el('stop'));
 document.documentElement.classList.add('onTrip');
 const scan=el('scan'),input=el('cashInput');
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
 const tender=el('tender');
 tender.value='';
 function changeDue(){
   const cash=parts()?.cashPaise||0;
   el('calc').hidden=!cash;
   const n=paise(tender.value)-cash;
   el('change').textContent=!cash||!tender.value?'':!Number.isSafeInteger(n)||n<0?tr('Check amount','টাকা যাচাই করুন'):tr('Return ','ফেরত দিন ')+money(n);
   return !cash||!tender.value||(Number.isSafeInteger(n)&&n>=0);
 }
 tender.oninput=changeDue;
 for(const b of el('calc').querySelectorAll('button'))b.onclick=()=>{tender.value=b.textContent.slice(1);changeDue()};
 function redraw(){
   changeDue();
   closeScan();finish.disabled=true;
   const p=parts();
   el('cashBox').hidden=method!=='cash'&&method!=='split';
   el('breakdown').textContent=!method?'':!p?tr('Enter cash from ₹0 to ₹','নগদ টাকার সীমা ₹০ থেকে ₹')+total.toFixed(2):tr('Cash ','নগদ ')+money(p.cashPaise)+tr('  ·  Online ','  ·  অনলাইন ')+money(p.onlinePaise);
   const needQR=!!p?.onlinePaise;
   el('showBalance').hidden=el('payment').hidden=!needQR;
   el('showBalance').disabled=!upi;
   el('payee').textContent=upi?tr('Customer enters the online amount in their UPI app.','কাস্টমার নিজের UPI অ্যাপে টাকার পরিমাণ লিখবেন।'):tr('Waiting for shop UPI ID…','দোকানের UPI ID আসছে…');
   finish.hidden=!p||(needQR&&!upi);


   finish.disabled=finish.hidden;
   
 }
 let waitingQR=false;
 function showQR(){
   if(disposed||waitingQR||scan.open)return;
   if(typeof RiderQR!=='function'){
     waitingQR=true;
     loadQR().then(()=>{waitingQR=false;if(!disposed&&!paused&&!done&&parts()?.onlinePaise)showQR()},()=>{
       waitingQR=false;if(!disposed)alert(tr('QR unavailable. Retry online.','QR লোড হয়নি। আবার চেষ্টা করুন।'));
     });
     return;
   }
   const p=parts();
   if(!p?.onlinePaise||!upi||!fresh||Date.now()-fresh>55000||collect.hidden)return;
   const show=true;
     const payload='upi://pay?pa='+encodeURIComponent(upi)+'&pn=Bake%20%26%20Grill&cu=INR';
     const canvas=el('code');
     if(canvas.qrPayload!==payload){
     const qr=new RiderQR(-1,0);qr.addData(payload);qr.make();
     const n=qr.getModuleCount(),ctx=canvas.getContext('2d');
     canvas.width=canvas.height=(n+8)*8;
     ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
     ctx.fillStyle='#000';
     for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*8,(y+4)*8,8,8);
     canvas.qrPayload=payload;
     }
     if(show&&fresh&&Date.now()-fresh<=55000&&!collect.hidden){
       const copy=el('scanCode');
       copy.width=copy.height=canvas.width;
       copy.getContext('2d').drawImage(canvas,0,0);
       scan.showModal();
     }

 }
 function choose(key){
   method=key;tender.value='';
   for(const k of ['cash','online','split'])el(k).classList.toggle('selected',k===key);
   redraw();
 }
 el('cash').onclick=()=>{input.value=total.toFixed(2);choose('cash')};
 el('split').onclick=()=>{input.value='';choose('split');input.focus()};
 el('online').onclick=()=>{choose('online');showQR()};
 el('fullCash').onclick=()=>{input.value=total.toFixed(2);redraw()};
 input.oninput=redraw;
 el('showBalance').onclick=showQR;

 el('online').disabled=true;
 loadQR().catch(()=>{});
 const offPay=db.doc('dispatchConfig/payment').onSnapshot({includeMetadataChanges:true},s=>{
   if(s.metadata.fromCache&&upi)return;
   upi=s.metadata.fromCache?'':s.data()?.upi||'8240266267@okbizaxis';
   el('online').disabled=!upi;
   redraw();
 });
 let submitting=false;
 tripResult=p=>{if(!disposed&&p.id===id&&p.session===openedSession){done=true;end('Delivered');returnList()}};
 let openedSession;
 finish.textContent=tr('Delivered','ডেলিভারি সম্পূর্ণ');
 finish.onclick=async()=>{
   const p=parts();
   if(!p||submitting||finish.disabled||collect.hidden||(p.onlinePaise&&!upi))return;
   if(!session||paused||!fresh||(navigator.onLine!==false&&Date.now()-fresh>55000)||Notification.permission!=='granted')return alert(tr('Wait for fresh GPS and alerts.','GPS আপডেট হওয়া পর্যন্ত অপেক্ষা করুন।'));
   if(!changeDue()){tender.focus();return}
   if(!confirm(tr('Mark #','অর্ডার #')+id.slice(-6)+tr(' delivered? Cash ',' ডেলিভারি সম্পূর্ণ? নগদ ')+money(p.cashPaise)+tr(' + Online ',' + অনলাইন ')+money(p.onlinePaise)))return;
   const key=prefix+id;
   if(queued(key)){renderQueue();pendingBox.scrollIntoView();return}
   const item={id,...p,session,amount:total,upi,attempt:crypto.randomUUID(),saved:Date.now()};
   try{localStorage.setItem(key,JSON.stringify(item))}
   catch{alert(tr('Cannot save. Check device storage and contact Master.','ফোনে সেভ হয়নি। দোকানে জানান।'));return}
   submitting=true;finish.disabled=true;renderQueue();
   pendingBox.scrollIntoView({block:'nearest'});
   await syncOne(item);
   if(!disposed){submitting=false;finish.disabled=finish.hidden}
 };
 let tripPin,arriving=false,arrived=false;
 const sendEvent=data=>window.riderApp.functions('us-central1').httpsCallable('riderEventV1')({id,session,...data});
 const arrive=el('arrived');
 arrive.disabled=false;arrive.textContent=tr('I’ve arrived','পৌঁছে গেছি');
 async function arrival(manual){
   if(arriving||arrived||disposed||paused||!session||done||submitting)return;
   if(manual&&!confirm(tr('Notify customer you have arrived?','কাস্টমারকে জানাবেন?')))return;
   arriving=true;arrive.disabled=true;
   try{
     await sendEvent({manual});
     if(disposed||done)return;
     arrived=true;arrive.textContent=tr('✓ Arrived','✓ পৌঁছেছি');
     navigator.vibrate?.([120,80,120]);
     if(!method&&!paused)collect.scrollIntoView({block:'nearest'});
   }catch{if(!disposed){arrive.disabled=false;if(manual)alert(tr('Could not sync. Retry.','আবার চেষ্টা করুন।'))}}
   finally{arriving=false}
 }
 arrive.onclick=()=>arrival(true);
 const issues=el('issues'),reason=el('reason'),report=el('report');
 issues.hidden=true;report.disabled=false;el('issueStatus').textContent='';
 reason.replaceChildren();
 ['No answer','Incorrect address','Customer unavailable','Order refused','Payment problem','Vehicle problem','Traffic delay'].forEach((r,i)=>reason.add(new Option(tr(r,['ফোন ধরছেন না','ভুল ঠিকানা','কাস্টমার নেই','অর্ডার নেননি','পেমেন্ট সমস্যা','গাড়ির সমস্যা','যানজট'][i]),r)));
 el('help').onclick=()=>issues.hidden=!issues.hidden;
 report.onclick=async()=>{
   if(!session||done||disposed||report.disabled)return;
   report.disabled=true;
   try{await sendEvent({reason:reason.value});if(!disposed){issues.hidden=true;el('issueStatus').textContent=tr('✓ Sent to shop','✓ দোকানে জানানো হয়েছে')}}
   catch(e){if(!disposed)el('issueStatus').textContent=e.message||'Retry'}
   finally{if(!disposed)report.disabled=false}
 };
 let backupTimer,warningTimer,jobTimer;
 let closeNav=null, launchNav=null;
 function openNavigation(map,eta,d,bar,mode){
   if(closeNav||paused||!session||disposed||!map.isConnected)return;
   if(!BGMaps.guide||typeof HTMLDialogElement==='undefined'||!HTMLDialogElement.prototype.showModal){
     BGMaps.focusTrip('follow',mode);map.scrollIntoView({block:'center'});return;
   }
   const dialog=document.createElement('dialog'),anchor=document.createComment('trip map');
   dialog.id='rideGuide';dialog.setAttribute('aria-label',tr('Delivery navigation','ডেলিভারি নেভিগেশন'));
   function add(parent,tag,value,fn){
     const node=document.createElement(tag);node.textContent=value;parent.append(node);
     if(fn){node.type='button';node.onclick=fn}
     return node;
   }
   const top=add(dialog,'div',''),prompt=add(top,'strong','');
   const healthLine=add(top,'small','');
   map.before(anchor);dialog.append(map);
   const bottom=add(dialog,'div',''),stats=add(bottom,'strong','');
   add(bottom,'small',(d.name||'Customer')+' · #'+id.slice(-6));
   const tools=add(bottom,'nav','');
   const follow=()=>BGMaps.focusTrip('follow',mode);
   add(tools,'button',tr('Follow','অনুসরণ'),follow);
   add(tools,'button',tr('Route','রুট'),()=>BGMaps.focusTrip('route',mode));
   const call=bar.querySelector('a.tel');if(call)tools.append(call.cloneNode(true));
   const pay=add(tools,'button',tr('Payment','পেমেন্ট'),()=>{
     if(collect.hidden)return;
     closeNav();collect.scrollIntoView({block:'start'});
   });
   add(tools,'button',tr('Exit','ফিরুন'),()=>closeNav());
   let message='',timer;
   function refresh(){
     const stale=!localFix||Date.now()-localFix.time>30000||!(localFix.accuracy<=50);
     const offline=navigator.onLine===false;
     prompt.textContent=offline?tr('Offline · check connection','অফলাইন · নেটওয়ার্ক দেখুন'):
       stale?tr('Waiting for precise GPS','সঠিক GPS-এর অপেক্ষা'):message;
     stats.textContent=stale||offline?'—':eta.textContent;
     healthLine.textContent=[el('gpsStatus').textContent,el('gpsSync').textContent].join(' · ');
     pay.disabled=collect.hidden;
   }
   closeNav=()=>{
     clearInterval(timer);BGMaps.guide(null);
     anchor.replaceWith(map);dialog.close();dialog.remove();closeNav=null;
     BGMaps.focusTrip('route',mode);
   };
   dialog.oncancel=e=>{e.preventDefault();closeNav()};
   document.body.append(dialog);dialog.showModal();
   BGMaps.guide(msg=>{message=msg;refresh()});follow();refresh();
   timer=setInterval(refresh,1000);
 }
 function tryNavigate(){
   if(navWanted&&launchNav&&!paused&&session&&!el('trip').hidden){
     navWanted=false;launchNav();
   }
 }

 let session,watch=null,last=0,timer,run=0,requested=false,paused=true,retry,expiry,hasStop=false;
 const tripKey='bgTrip:'+id;
 const offStop=db.collection('riderStops').doc(id).onSnapshot({includeMetadataChanges:true},snap=>{
   if(snap.metadata.fromCache&&hasStop)return;
   if(closeNav){navWanted=true;closeNav()}
   launchNav=null;BGMaps.clear();closeScan();dest.replaceChildren();
   collect.hidden=true;
   if(!snap.exists||snap.metadata.fromCache){hasStop=false;return;}
   hasStop=true;const d=snap.data();
   if(Number.isFinite(total)&&total!==Number(d.total)){
     method='';input.value='';tender.value='';closeScan();
     for(const key of ['cash','online','split'])el(key).classList.toggle('selected',false);
     state.textContent=tr('POS bill changed. Select payment again.','POS বিল বদলেছে। পেমেন্ট আবার বেছে নিন।');
   }
   total=d.total==null?NaN:Number(d.total);collect.hidden=!fresh||!Number.isFinite(total);
   if(!Number.isFinite(total)){
     const warning=document.createElement('p');warning.textContent=tr('Payment on hold. Contact shop before collection.','টাকা নেওয়ার আগে দোকানে যোগাযোগ করুন।');dest.append(warning);
   }
   el('due').textContent=tr('Collect ₹','আদায়যোগ্য ₹')+total.toFixed(2);
   redraw();
   const pin=tripPin=d.pin||BGRiderStop.pin(d);
   function line(tag,value,style=''){
     const node=document.createElement(tag);node.textContent=value;node.className=style;dest.append(node);return node;
   }
   line('h2',(d.name||'Customer')+' · #'+id.slice(-6));
   if(d.discountPaise>0)line('p',tr('POS discount included ₹','POS ছাড় অন্তর্ভুক্ত ₹')+(d.discountPaise/100).toFixed(2));
   line('p',d.address||'Address unavailable • Call customer');
   if(d.landmark&&!d.address?.includes(d.landmark))line('p',tr('Landmark • ','কাছাকাছি • ')+d.landmark);
   if(d.instructions)line('p',d.instructions,'note');
   for(const [label,value] of [[tr('Call','ফোন'),d.phone],[tr('Alternate','বিকল্প'),d.alternatePhone]]){
     const num=String(value||'').replace(/\D/g,'').replace(/^(?:91|0)(?=\d{10}$)/,'');
     if(/^\d{10}$/.test(num))line('a',label+' • '+num,'tel').href='tel:+91'+num;
   }
   function route(label,url){
     const a=line('a',label,'route');a.href=url;a.target='_blank';a.rel='noopener noreferrer';
   }
   if(pin){
     line('small',tr('CUSTOMER DROP-OFF PIN','কাস্টমারের পিন'));
     const map=line('div','','rideMap');
     const eta=line('p',tr('Waiting for GPS','GPS-এর অপেক্ষা'),'eta');
     BGMaps.trip(map,pin,eta,mode);
     if(localFix&&!paused&&Date.now()-localFix.time<30000)Promise.resolve(BGMaps.update(localFix)).catch(()=>{});
     const modes=line('div','','gpsModes');
     const follow=document.createElement('button'),overview=document.createElement('button');
     function mode(v){
       follow.setAttribute('aria-pressed',String(v==='follow'));
       overview.setAttribute('aria-pressed',String(v==='route'));
     }
     follow.textContent=tr('Follow bike','বাইক অনুসরণ');
     overview.textContent=tr('See route','পুরো রুট');
     follow.type=overview.type='button';
     follow.onclick=()=>BGMaps.focusTrip('follow',mode);
     overview.onclick=()=>BGMaps.focusTrip('route',mode);
     modes.append(follow,overview);mode('route');
     launchNav=()=>openNavigation(map,eta,d,bar,mode);
     const nav=line('button',tr('Navigate','রাস্তা'),'route');
     nav.type='button';nav.onclick=launchNav;
     route(tr('Directions ↗','দিকনির্দেশ ↗'),directionsURL(pin));
   }else{
     line('p',tr('No GPS pin available. Confirm the address by phone.','পিন নেই। ফোনে ঠিকানা যাচাই করুন।'),'note');
     if(d.address)route('Search address ↗','https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(d.address+', India'));
   }
   const sheet=document.createElement('div'),handle=document.createElement('button'),bar=document.createElement('div');
   sheet.className='dropSheet';bar.className='tripBar';handle.className='grip';
   const mapNode=dest.querySelector('.rideMap');
   const details=document.createElement('div');details.className='dropInfo';
   for(const node of [...dest.children]){
     if(node===mapNode)continue;
     if(node.tagName==='SMALL'&&mapNode){node.remove();continue}
     if(node.matches('a.tel')&&!bar.querySelector('a.tel')){const phoneLine=document.createElement('p');phoneLine.textContent=node.textContent;details.append(phoneLine);node.textContent=tr('Call','ফোন');bar.append(node)}
     else if(node.matches('button.route'))bar.append(node);
     else if(node.matches('a.route')){bar.append(node)}
     else if(node.tagName==='H2'||node.matches('.eta'))sheet.append(node);
     else details.append(node)
   }
   const pay=document.createElement('button');pay.textContent=tr('Payment','পেমেন্ট');pay.onclick=()=>collect.scrollIntoView({block:'start'});
   bar.append(pay);
   const setOpen=open=>{
     details.hidden=!open;handle.setAttribute('aria-expanded',String(open));
     handle.textContent=open?tr('Hide details ⌄','তথ্য লুকান ⌄'):tr('Show address & details ⌃','ঠিকানা দেখুন ⌃');
   };
   let y;
   handle.onclick=()=>setOpen(details.hidden);
   handle.ontouchstart=e=>{y=e.touches[0].clientY};
   handle.addEventListener('touchend',e=>{const delta=e.changedTouches[0].clientY-y;if(Math.abs(delta)>24){e.preventDefault();setOpen(delta<0)}},{passive:false});
   setOpen(true);sheet.prepend(handle);sheet.append(details);dest.append(sheet,bar);
   if(!requested&&d.version!==2){
     requested=true;
     window.riderApp.functions('us-central1').httpsCallable('riderRefreshStopV1')({id}).catch(()=>{});
   }
   if(session&&!paused)el('trip').hidden=false;
   tryNavigate();
 },()=>{closeNav?.();launchNav=null;BGMaps.clear();hasStop=false;dest.replaceChildren();collect.hidden=true;});
 const point=db.collection('riderLocations').doc(id);

 function end(message,clear=false){
   if(closeNav){navWanted=!paused&&!!session&&!done;closeNav()}
   wake?.release().catch(()=>{});wake=null;closeScan();run++;localFix=null;confirmedAt=0;accuracyM=null;fresh=0;collect.hidden=true;el('trip').hidden=true;
   clearTimeout(backupTimer);clearTimeout(warningTimer);clearTimeout(retry);start.hidden=!session;stop.hidden=true;
   clearTimeout(timer);
   if(watch!==null)navigator.geolocation.clearWatch(watch);
   watch=null;stop.disabled=true;start.disabled=!session;
   healthUpdate();state.textContent=message;
   if(clear&&session)point.set({session,at:firebase.firestore.FieldValue.serverTimestamp()}).catch(()=>{});
 }
 jobTimer=setTimeout(()=>{if(!disposed&&!session)state.textContent=tr('Waiting for assignment sync. Check internet.','অর্ডার সিঙ্ক হচ্ছে। ইন্টারনেট দেখুন।')},10000);
 const offJob=db.collection('riderJobs').doc(id).onSnapshot({includeMetadataChanges:true},snap=>{
   if(snap.metadata.fromCache)return;
   clearTimeout(jobTimer);const job=snap.data();
   if(!job||session&&session!==job.session){session=null;return end('Assignment changed. Reopen your delivery link.');}
   session=openedSession=job.session;
   clearTimeout(expiry);expiry=setTimeout(()=>{dest.replaceChildren();session=null;end('Session expired. Ask Master to renew, then reopen this delivery.');},Math.max(0,job.started.toMillis()+7200000-Date.now()));
   if(watch===null){
     try{paused=sessionStorage.getItem(tripKey)!==session}catch{}
     start.disabled=false;state.textContent=tr('Assigned • Ready to leave','ডেলিভারি শুরু করতে পারেন');
     if(!paused)begin();
   }
 },()=>{clearTimeout(jobTimer);session=null;end('Delivery ended or access unavailable. Check your login and assignment.');});
 function reconnect(){
   if(!session||paused||done)return;
   end(tr('Reconnecting GPS…','GPS আবার চালু হচ্ছে…'));
   retry=setTimeout(()=>{if(navigator.onLine!==false&&!paused&&session)begin()},4000);
 }
 const clock=setInterval(()=>{healthUpdate();if(navigator.onLine!==false&&fresh&&Date.now()-fresh>55000)reconnect()},3000);
 function begin(){
   if(!session||watch!==null||done)return;
   if(navigator.onLine===false){state.textContent=tr('Reconnect to resume GPS','GPS চালাতে ইন্টারনেট সংযোগ দিন');return}
   clearTimeout(retry);
   paused=false;
   try{sessionStorage.setItem(tripKey,session)}catch{}
   start.hidden=true;stop.hidden=false;
   el('trip').hidden=!hasStop;
   if(Notification.permission!=='granted')return location.reload();
   keepAwake();
   if(!navigator.geolocation)return end('GPS unavailable.');
   const key=++run;
   last=0;fresh=0;collect.hidden=true;start.disabled=true;stop.disabled=false;state.textContent=tr('Finding GPS…','GPS খোঁজা হচ্ছে…');
   localFix=null;confirmedAt=0;accuracyM=null;healthUpdate();
   tryNavigate();
   let best=Infinity,serial=0,pending=false,lastDraw=0;
   function showRetry(message){
     if(run!==key)return;
     state.textContent=message;
     start.hidden=false;start.disabled=false;start.textContent=tr('Retry GPS','GPS আবার চেষ্টা করুন');
   }
   function denied(){
     if(run!==key)return;
     pause();
     state.textContent=tr('Allow location for bakeandgrill.in in Chrome and enable phone location. Then resume.','ফোনের লোকেশন চালু করুন। Chrome-এ bakeandgrill.in-এর লোকেশন অনুমতি দিয়ে আবার চালু করুন।');
   }
   async function receive(pos){

       if(run!==key||navigator.onLine===false||!pos?.coords||!Number.isFinite(pos.timestamp)||Math.abs(Date.now()-pos.timestamp)>30000)return;
       const {latitude:lat,longitude:lon}=pos.coords;
       const accuracy=pos.coords.accuracy??Infinity;
       if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||(!lat&&!lon)||(pos.coords.accuracy!=null&&!Number.isFinite(accuracy))||accuracy<0)return;
       if(localFix&&(pos.timestamp<localFix.time||pos.timestamp===localFix.time&&accuracy>=localFix.accuracy))return;
       if(Number.isFinite(accuracy)&&accuracy>150){
         if(!localFix||Date.now()-localFix.time>30000)showRetry(tr('GPS too imprecise. Enable precise location.','GPS দুর্বল। সঠিক লোকেশন চালু করুন।'));
         return;
       }
       if(localFix&&Date.now()-localFix.time<10000&&accuracy>Math.max(50,localFix.accuracy*3))return;
       localFix={lat,lon,time:pos.timestamp,accuracy,heading:pos.coords.heading,speed:pos.coords.speed};accuracyM=Number.isFinite(accuracy)?Math.ceil(accuracy):null;
       if(Date.now()-lastDraw>=2500||best>100&&accuracy<=100){
         lastDraw=Date.now();healthUpdate();
         try{Promise.resolve(BGMaps.update(localFix)).catch(()=>{})}catch{}
       }
       if(pending&&!(best>100&&accuracy<=100))return;
       if(Date.now()-last<12000&&!(best>100&&accuracy<=100))return;
       best=accuracy;
       const seq=++serial;pending=true;
       clearTimeout(warningTimer);
       warningTimer=setTimeout(()=>{if(seq===serial&&pending)showRetry(tr('GPS found. Check internet for server sync.','GPS পাওয়া গেছে। সিঙ্কের জন্য ইন্টারনেট দেখুন।'))},10000);

       last=Date.now();
       state.textContent=tr('Sending GPS…','GPS পাঠানো হচ্ছে…');
       try{
         await point.set({session,fix:new Date(pos.timestamp),lat:pos.coords.latitude,lng:pos.coords.longitude,at:firebase.firestore.FieldValue.serverTimestamp()});
         if(run!==key||seq!==serial)return;
         clearTimeout(warningTimer);pending=false;
         if(Notification.permission==='granted'&&Date.now()-pos.timestamp<55000){
           start.hidden=true;
           fresh=pos.timestamp;confirmedAt=Date.now();healthUpdate();
           try{
             const here={lat:pos.coords.latitude,lon:pos.coords.longitude};

             if(accuracy<=35&&tripPin&&BGMaps.distance(tripPin,here)<=.05)arrival(false);
           }catch{/* Map failures must not restart a successful GPS upload. */}
           if(!pendingBox.hidden){const pending=queued(prefix+id);if(pending?.session===session)syncOne(pending)}
           el('trip').hidden=!hasStop;collect.hidden=!Number.isFinite(total);state.textContent=(accuracy>100?tr('Approximate location • ','আনুমানিক লোকেশন • '):tr('Sharing • ','GPS চালু • '))+new Date().toLocaleTimeString();
         }
       }catch(err){
         if(run!==key||seq!==serial)return;
         pending=false;clearTimeout(warningTimer);
         if(err.code==='permission-denied')end(tr('GPS sync denied. Check assignment and automatic phone time.','GPS সিঙ্ক হয়নি। অর্ডার ও ফোনের অটোমেটিক সময় দেখুন।'));
         else reconnect();
       }
   }
   function locate(){
     if(run!==key)return;
     const recent=()=>pending||fresh&&Date.now()-fresh<30000;
     const weak=()=>{if(!recent())showRetry(tr('Weak GPS. Check phone location or move outdoors.','GPS দুর্বল। ফোনের লোকেশন দেখুন বা খোলা জায়গায় যান।'))};
     clearTimeout(backupTimer);
     backupTimer=setTimeout(()=>{
       if(run!==key||recent())return;
       navigator.geolocation.getCurrentPosition(p=>{
         if(run===key&&!recent()&&p?.coords?.accuracy<=150)receive(p);
         else if(run===key)weak();
       },e=>e.code===1?denied():weak(),{enableHighAccuracy:false,maximumAge:10000,timeout:7000});
     },3500);
     if(!recent())warningTimer=setTimeout(weak,12000);
     const handle=navigator.geolocation.watchPosition(receive,e=>{
       if(run!==key)return;
       if(e.code===1)denied();else weak();
     },{enableHighAccuracy:true,maximumAge:5000,timeout:20000});
     if(run!==key){navigator.geolocation.clearWatch(handle);return}
     watch=handle;
     function monitor(){
       if(run!==key)return;
       if(pending&&Date.now()-last>30000&&!fresh){showRetry(tr('Location ready · Server has not confirmed. Check internet.','লোকেশন পাওয়া গেছে · সিঙ্ক বাকি। ইন্টারনেট দেখুন।'))}
       if(localFix&&Date.now()-localFix.time<20000){timer=setTimeout(monitor,15000);return}
       navigator.geolocation.clearWatch(watch);locate();
     }
     timer=setTimeout(monitor,30000);
   }
   locate();
 };
 function pause(){
   paused=true;try{sessionStorage.removeItem(tripKey)}catch{}
   end(tr('GPS paused. Tap Resume to share again.','GPS বন্ধ আছে। আবার চালু করতে নিচে চাপুন।'),true);start.textContent=tr('Resume GPS','আবার GPS চালু করুন');
 }
 start.onclick=()=>{if(watch!==null)end('');begin()};
 stop.onclick=pause;
 function resume(){if(session&&!paused&&!done&&watch===null&&navigator.onLine!==false)begin()}
 listen(window,'online',resume);
 listen(window,'pageshow',resume);
 listen(document,'visibilitychange',()=>{
   if(!document.hidden&&session&&!paused&&!done){
     if(navigator.onLine!==false&&watch!==null&&(!fresh||Date.now()-fresh>30000)){
       end(tr('Refreshing GPS…','GPS আপডেট হচ্ছে…'));
     }
     resume();keepAwake();
   }
 });
 listen(window,'pagehide',()=>end('Sharing paused.',true));
 listen(window,'offline',()=>{
   if(paused||!session)return;
   if(!fresh)return end(tr('Offline · GPS will retry when connected','অফলাইন · সংযোগ ফিরলে GPS আবার চালু হবে'),true);
   run++;clearTimeout(timer);if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null;
   healthUpdate();state.textContent=tr('Offline · Delivery will be saved locally','অফলাইন · ফোনে সেভ হবে');
 });
 return ()=>{
   document.documentElement.classList.remove('onTrip');
   el('trip').before(el('stop'));el('trip').after(el('back'));activeBar.remove();
   if(health)health.hidden=true;tripResult=null;disposed=true;clearTimeout(jobTimer);events.abort();offPay();offStop();offJob();clearInterval(clock);clearTimeout(expiry);
   end('',!done);session=null;paused=true;BGMaps.clear();dest.replaceChildren();
   start.hidden=stop.hidden=el('hint').hidden=true;
 };
 }
})().catch(()=>{document.querySelector('#state').textContent='Unable to connect. Check your account and refresh.'});
