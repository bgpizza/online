(()=>{
 const el=id=>document.getElementById(id),bn=localStorage.getItem('bgLang')==='bn',tr=(en,b)=>bn?b:en;
 const root=document.documentElement;
 root.classList.toggle('night',localStorage.getItem('bgNight')==='1');
 if(bn){
  root.lang='bn';document.querySelectorAll('[data-bn]').forEach(n=>n.textContent=n.dataset.bn);
  for(const [key,val] of Object.entries({install:'অ্যাপ ইনস্টল',alerts:'নোটিফিকেশন ও GPS চালু করুন',start:'GPS চালু করুন',stop:'GPS বন্ধ রাখুন',back:'সব ডেলিভারি',cash:'নগদ',online:'অনলাইন · QR',fullCash:'পুরো নগদ',showBalance:'QR দেখান',finish:'ডেলিভারি সম্পূর্ণ',refreshInbox:'রিফ্রেশ',sound:'অ্যালার্ট পরীক্ষা',lang:'English',empty:'নতুন অর্ডার এখানে দেখাবে।'}))el(key).textContent=val;
  el('cashInput').placeholder='নগদ টাকার পরিমাণ';
  document.querySelector('[for="cashInput"]').textContent='নগদ পেয়েছি (₹)';
  el('hint').textContent='ডেলিভারি চলাকালীন GPS শেয়ার হচ্ছে। অ্যাপ খোলা রাখুন।';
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
   const titles=bn?['হোম','অর্ডার','ম্যাপ','ওয়ালেট','প্রোফাইল']:['Home','Orders','Map','Wallet','Profile'];
   const tabs=[...document.querySelectorAll('#dock button')];
   let page=0,points=[],here=null,onDuty=true,nearest=false;
   const heading=document.querySelector('h1');
   const name=profile.name||'Rider';
   el('myName').textContent=name;el('myPhone').textContent=phone;
   const pic='bgPic:'+phone;
   function avatar(){
     const src=localStorage.getItem(pic);
     el('portrait').textContent=name.slice(0,1).toUpperCase();
     if(src?.startsWith('data:image/jpeg;base64,')){
       const img=new Image();img.src=src;el('portrait').replaceChildren(img);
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
     if(onDuty&&!confirm(tr('Pause new auto-assignments? Existing orders stay with you.','নতুন অটো অ্যাসাইনমেন্ট বন্ধ করবেন? চলতি অর্ডার থাকবে।')))return;
     try{await account.update({onDuty:!onDuty})}catch{alert('Unable to update duty status.')}
   };
   function drawMap(){
     if(page!==2)return;
     el('overviewMap').hidden=!points.some(s=>s.pin)&&!here;
     el('mapKey').textContent=points.filter(s=>s.pin).length?tr('Numbers match the stops below · Blue is you','নম্বর অনুযায়ী নিচে অর্ডার দেখুন · নীল চিহ্ন আপনি'):tr('No customer pins yet','কোনও পিন নেই');
     BGMaps.plot(points,here).catch(()=>{el('mapKey').textContent='Map unavailable'});
   }
   function show(i){
     page=i;
     heading.textContent=i?titles[i]:tr('My deliveries','আমার ডেলিভারি');
     tabs.forEach((b,k)=>{b.classList.toggle('selected',k===i);b.setAttribute('aria-current',k===i?'page':'false')});
     el('summary').hidden=i!==0;el('routes').hidden=i>2;el('mapPage').hidden=i!==2;
     el('money').hidden=i!==3;el('profilePage').hidden=i!==4;
     if(i===4)navigator.permissions?.query({name:'geolocation'}).then(p=>{el('permissions').textContent='GPS · '+p.state+'   |   Push · '+Notification.permission}).catch(()=>{});
     drawMap();window.scrollTo(0,0);
   }
   tabs.forEach((b,i)=>{b.onclick=()=>show(i);b.querySelector('span').textContent=titles[i]});
   el('openWallet').onclick=()=>show(3);
   el('lang').onclick=()=>{localStorage.setItem('bgLang',bn?'en':'bn');location.reload()};
   function mode(){el('mode').textContent=root.classList.contains('night')?tr('Light mode','লাইট মোড'):tr('Dark mode','ডার্ক মোড')}
   mode();el('mode').onclick=()=>{localStorage.setItem('bgNight',root.classList.toggle('night')?'1':'0');mode()};
   el('sound').onclick=()=>{unlock();setTimeout(ring,100)};
   function locate(){
     navigator.geolocation.getCurrentPosition(p=>{here={lat:p.coords.latitude,lon:p.coords.longitude};render()},()=>{el('state').textContent=tr('Location unavailable','GPS পাওয়া যায়নি')},{maximumAge:15000,timeout:10000,enableHighAccuracy:true});
   }
   el('locate').onclick=locate;
   el('sort').onclick=()=>{nearest=!nearest;el('sort').textContent=nearest?tr('Newest first','নতুন আগে'):tr('Nearest first','কাছের অর্ডার আগে');if(nearest)locate();else render()};
   function render(){
     const list=el('jobs');
     const items=[...list.children];
     for(const link of items){
       const s=link.stopData||{};
       link.km=here&&s.pin?BGMaps.distance(s.pin,here):Infinity;
       const minutes=Math.ceil((link.started+1200000-Date.now())/60000);
       const label=link.querySelector('.estimate');
       label.textContent=[s.total!=null?'₹'+s.total:'',Number.isFinite(link.km)?link.km.toFixed(1)+tr(' km direct',' কিমি সরাসরি'):'',minutes>0?minutes+tr(' min left',' মিনিট বাকি'):tr('Over 20 min','২০ মিনিট পেরিয়েছে')].filter(Boolean).join(' · ');
       label.classList.toggle('late',minutes<=0);
       if(minutes<=0&&!link.warned){link.warned=true;ring()}
     }
     items.sort((a,b)=>nearest?a.km-b.km||b.started-a.started:b.started-a.started);
     points=items.map((a,i)=>{
       if(list.children[i]!==a)list.insertBefore(a,list.children[i]||null);
       a.querySelector('.seq').textContent=i+1;
       return {...a.stopData,id:a.orderKey};
     });
     drawMap();
   }
   show(0);locate();
   RiderLedger(el('ledger'),phone,s=>{
     for(const [key,value] of Object.entries({completed:s.count,dailyCash:s.cash,dailyOnline:s.online,dueShop:s.due}))el(key).textContent=value;
   });
   return {render,show};
 }
 window.BGUI={tr,ring,setup};
})();