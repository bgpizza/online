(()=>{
 function distance(a,b){
   const rad=Math.PI/180,s=Math.sin;
   return 12742*Math.asin(Math.min(1,Math.sqrt(s((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*s((b.lon-a.lon)*rad/2)**2)));
 }

 const xy=p=>({lat:p.lat,lng:p.lon});
 function mark(map,p,label,kind,title){
   const el=document.createElement('div');el.className='bgPin '+kind;
   el.style.width=el.style.height='32px';el.textContent=kind==="me"?"🏍️":label;el.title=title;
   el.setAttribute('aria-label',title);
   return BGGoogle.pin(map,xy(p),el);
 }
 function fit(map,positions){
   if(!positions.length)return;
   if(positions.length===1){map.setCenter(positions[0]);map.setZoom(16);return}
   const bounds=new google.maps.LatLngBounds();
   positions.forEach(p=>bounds.extend(p));
   google.maps.event.addListenerOnce(map,'idle',()=>{if(map.getZoom()>17)map.setZoom(17)});
   map.fitBounds(bounds,38);
 }
 let overview,markers=[],version=0,plotted;
 async function plot(stops,here){
   const node=document.getElementById('overviewMap'),v=++version;
   if(!node||!node.offsetWidth)return;
   const key=JSON.stringify([here,stops.map(s=>[s.id,s.name,s.pin]),node.offsetWidth,node.offsetHeight]);
   if(overview&&key===plotted)return;
   await BGGoogle.ready();
   if(v!==version||!node.offsetWidth)return;
   overview??=BGGoogle.create(node,{lat:22.3908125,lng:88.2189375},13);
   markers.forEach(m=>m.remove());markers=[];
   const points=[];
   stops.forEach((s,i)=>{
     if(!s.pin)return;
     points.push(xy(s.pin));markers.push(mark(overview,s.pin,String(i+1),'drop',s.name||s.id.slice(-6)));
   });
   if(here){points.push(xy(here));markers.push(mark(overview,here,'●','me','Rider'))}
   fit(overview,points);plotted=key;
 }
 let active,tripView,canvas;
 function clear(){
   if(!active)return;
   active.resize?.disconnect();active.me?.remove();active.drop?.remove();active.line?.setMap(null);
   canvas?.remove();active=null;
 }
 async function trip(node,pin,info){
   clear();const a=active={node,pin,info,at:0};
   try{
     await BGGoogle.ready();if(active!==a)return;
     if(!canvas){canvas=document.createElement('div');canvas.style.cssText='width:100%;height:100%'}
     node.append(canvas);
     tripView??=BGGoogle.create(canvas,xy(pin),16);
     a.m=tripView;a.m.setCenter(xy(pin));a.m.setZoom(16);
     a.drop=mark(a.m,pin,'1','drop','Customer');
     if(window.ResizeObserver){
       a.resize=new ResizeObserver(()=>{if(active===a&&node.offsetWidth)fit(a.m,a.path||[xy(pin),...(a.here?[xy(a.here)]:[])])});
       a.resize.observe(node);
     }
     if(a.here)update(a.here);
   }catch{info.textContent='Google Maps unavailable • Use Directions'}
 }
 async function update(p){
   const a=active;if(!a)return;
   a.here=p;if(!a.m)return;
   if(!a.me){
     a.me=mark(a.m,p,'●','me','Rider');fit(a.m,[xy(p),xy(a.pin)]);
   }else a.me.move(xy(p));
   const km=distance(p,a.pin);
   if(km<.035){a.info.textContent='Near delivery pin';a.line?.setMap(null);a.at=0;return}
   if(a.at&&Date.now()-a.at<90000)return;
   if(a.last&&a.path&&distance(p,a.last)<.1&&Date.now()-a.at<300000)return;
   const stamp=a.at=Date.now();a.last=p;
   a.info.textContent=km.toFixed(2)+' km · Direct distance';
   try{
     const {Route}=await google.maps.importLibrary('routes');
     if(active!==a||a.at!==stamp)return;
     const response=await Route.computeRoutes({origin:xy(p),destination:xy(a.pin),travelMode:'DRIVING',routingPreference:'TRAFFIC_UNAWARE',fields:['path','distanceMeters','durationMillis']});
     if(active!==a||a.at!==stamp)return;
     const r=response.routes?.[0];
     if(!r?.path?.length||!Number.isFinite(r.distanceMeters)||!Number.isFinite(r.durationMillis))throw Error('Route unavailable');
     a.line?.setMap(null);a.path=r.path;
     a.line=new google.maps.Polyline({map:a.m,path:a.path,strokeColor:'#126547',strokeWeight:6,strokeOpacity:.9});
     if(!a.fitted){fit(a.m,a.path);a.fitted=true}
     const bn=document.documentElement.lang==='bn';
     const eta=new Date(stamp+r.durationMillis).toLocaleTimeString(bn?'bn-IN':'en-IN',{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit'});
     a.info.textContent=(r.distanceMeters/1000).toFixed(1)+' km · ~'+Math.max(1,Math.ceil(r.durationMillis/60000))+(bn?' মিনিট · সম্ভাব্য আগমন ':' min · ETA ')+eta;
   }catch{
     if(active===a&&a.at===stamp){a.line?.setMap(null);a.path=null;a.info.textContent=km.toFixed(2)+' km · Direct distance only'}
   }
 }
 window.BGMaps={distance,plot,trip,update,clear};
})();
