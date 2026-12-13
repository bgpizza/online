(()=>{
 let loading;
 const Lready=()=>loading??=new Promise((resolve,reject)=>{
   const css=document.createElement('link');css.rel='stylesheet';css.href='/rider/leaflet.css';document.head.append(css);
   const script=document.createElement('script');script.src='/rider/leaflet.min.js';script.onload=()=>resolve(window.L);script.onerror=reject;document.head.append(script);
 });
 function distance(a,b){
   const rad=Math.PI/180,s=Math.sin;
   return 12742*Math.asin(Math.min(1,Math.sqrt(s((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*s((b.lon-a.lon)*rad/2)**2)));
 }
 const marker=(latlng,label,type)=>L.marker(latlng,{icon:L.divIcon({className:'bgPin '+type,html:label,iconSize:[32,32],iconAnchor:[16,16]})});
 function create(node){
   const m=L.map(node,{attributionControl:false,zoomControl:false});
   L.control.attribution({prefix:false}).addTo(m);
   L.control.zoom({position:'topright'}).addTo(m);
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'}).addTo(m);
   return m;
 }
 const xy=p=>[p.lat,p.lon];
 let overview,layer;
 async function plot(stops,here){
   const node=document.getElementById('overviewMap');
   if(!node||!node.offsetWidth)return;
   await Lready();
   if(!node.offsetWidth)return;
   if(!overview){overview=create(node);layer=L.layerGroup().addTo(overview)}
   overview.invalidateSize();layer.clearLayers();
   const points=[];
   stops.forEach((s,i)=>{
     if(!s.pin)return;
     const p=xy(s.pin);points.push(p);
     const label=document.createElement('b');label.textContent=s.name||s.id.slice(-6);
     marker(p,String(i+1),'drop').bindTooltip(label).addTo(layer);
   });
   if(here){points.push(xy(here));marker(xy(here),'●','me').addTo(layer)}
   if(points.length)overview.fitBounds(points,{padding:[35,35],maxZoom:16});
   else overview.setView([22.4,88.25],10);
 }
 let active;
 function clear(){
   active?.resize?.disconnect();active?.controller?.abort();active?.m?.remove();active=null;
 }
 async function trip(node,pin,info){
   clear();const a=active={node,pin,info,at:0};
   try{
     await Lready();if(a!==active)return;
     a.m=create(node).setView(xy(pin),16);
     marker(xy(pin),'1','drop').addTo(a.m);
     a.resize=new ResizeObserver(()=>{if(active===a&&node.offsetWidth)a.m.invalidateSize()});a.resize.observe(node);
     if(a.here)update(a.here);
   }catch{info.textContent='Map unavailable • Use Directions'}
 }
 async function update(p){
   const a=active;if(!a)return;
   a.here=p;if(!a.m)return;
   if(!a.me){
     a.me=marker(xy(p),'●','me').addTo(a.m);
     a.m.fitBounds([xy(p),xy(a.pin)],{padding:[38,38],maxZoom:17});
   }else a.me.setLatLng(xy(p));
   const km=distance(p,a.pin);
   if(km<.035){a.info.textContent='Near delivery pin';a.controller?.abort();return}
   if(Date.now()-a.at<45000)return;
   a.at=Date.now();a.controller?.abort();a.controller=new AbortController();
   a.info.textContent=km.toFixed(2)+' km · Direct distance';
   const timeout=setTimeout(()=>a.controller.abort(),8000);
   try{
     const pair=q=>q.lon.toFixed(5)+','+q.lat.toFixed(5);
     const res=await fetch('https://router.project-osrm.org/route/v1/driving/'+pair(p)+';'+pair(a.pin)+'?overview=full&geometries=geojson',{signal:a.controller.signal,referrerPolicy:'no-referrer'});
     const r=(await res.json()).routes?.[0];
     if(a!==active||!r?.geometry?.coordinates?.length)return;
     a.line?.remove();a.line=L.polyline(r.geometry.coordinates.map(([x,y])=>[y,x]),{color:'#106c55',weight:6,opacity:.87}).addTo(a.m);
     if(!a.fitted){a.m.fitBounds(a.line.getBounds(),{padding:[32,32],maxZoom:17});a.fitted=true}
     a.info.textContent=(r.distance/1000).toFixed(1)+' km · ~'+Math.max(1,Math.ceil(r.duration/60))+' min';
   }catch{if(active===a)a.line?.remove()}finally{clearTimeout(timeout)}
 }
 window.BGMaps={distance,plot,trip,update,clear:()=>{active?.resize?.disconnect();clear()}};
})();