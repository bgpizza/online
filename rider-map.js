window.deliveryMap=(()=>{
 let current,off,timer,dispose,loading;
 const bike='<svg viewBox="0 0 56 56" role="img" aria-label="Delivery bike" xmlns="http://www.w3.org/2000/svg"><circle cx="28" cy="28" r="26" fill="#103a2b" stroke="white" stroke-width="3"/><g stroke="#081d18" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><g fill="white"><circle cx="16" cy="36" r="5.4"/><circle cx="40" cy="36" r="5.4"/></g><path d="M16 36h14l5-11 5 11" fill="none" stroke="#ffca48" stroke-width="3"/><path d="M9 32q2-8 11-8h7l2 10H10Zm23 0 3-11h4l6 10q-7-3-13 1" fill="#ffbd33"/><rect x="9" y="16" width="13" height="11" rx="2" fill="#ffbd33"/><path d="M15 16v5" stroke="white"/><path d="M22 25q0-6 5-7l6 5h4" stroke="white" stroke-width="4" fill="none"/><path d="M23 26h7l-1 7" stroke="#a6d7c7" stroke-width="4" fill="none"/><circle cx="29" cy="14" r="5" fill="#ffbf36"/><path d="M30 14h4"/></g></svg>';
 function ready(){
   if(window.L)return Promise.resolve(window.L);
   return loading??=new Promise((resolve,reject)=>{
     const script=document.createElement('script');
     script.src='/rider/leaflet.min.js';script.onload=()=>resolve(window.L);
     script.onerror=()=>{loading=null;reject()};document.head.append(script);
   });
 }
 return id=>{
   if(current===id)return;
   current=id;off?.();dispose?.();clearInterval(timer);
   const box=document.getElementById('riderMap');
   box.replaceChildren();box.hidden=true;
   if(!id)return;
   const label=document.createElement('p'),map=document.createElement('div');
   map.className='bikeMap';map.setAttribute('aria-label','Delivery rider location');
   box.append(label,map);
   let point,online=false,view,marker,closed=false,busy=false;
   function remove(){view?.remove();view=marker=null}
   dispose=()=>{closed=true;remove()};
   async function render(){
     if(closed)return;

     const age=Date.now()-(point?.fix?.toMillis()||0);
     const valid=Number.isFinite(point?.lat)&&Number.isFinite(point?.lng);
     box.hidden=!valid;
     map.hidden=!online||age>60000||age< -30000||!valid;
     if(map.hidden){label.textContent='Rider location paused • Waiting for a fresh GPS update';remove();return;}
     label.textContent='Rider location • Updated '+new Date(point.at.toMillis()).toLocaleTimeString();
     if(busy)return;
     busy=true;
     try{
       const L=await ready();
       if(closed||map.hidden||!point||Date.now()-point.fix.toMillis()>60000)return;
       const pos=[point.lat,point.lng];
       if(!view){
         view=L.map(map,{scrollWheelZoom:false,attributionControl:false}).setView(pos,16);
         L.control.attribution({prefix:false}).addTo(view);
         L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'}).addTo(view);
         marker=L.marker(pos,{icon:L.divIcon({className:'deliveryBike',html:bike,iconSize:[50,50],iconAnchor:[25,25]}),title:'Bake & Grill delivery rider'}).addTo(view);
       }else if(!marker.getLatLng().equals(pos)){
         marker.setLatLng(pos);
         view.panTo(pos,{animate:true,duration:0.6});
       }
     }catch{remove();label.textContent='Map unavailable • Retrying…'}
     finally{busy=false}
   }
   timer=setInterval(render,5000);
   off=db.collection('riderLocations').doc(id).onSnapshot({includeMetadataChanges:true},s=>{
     if(current!==id)return;
     online=!s.metadata.fromCache;point=s.data();render();
   },()=>{if(current===id){point=null;render();}});
 };
})();