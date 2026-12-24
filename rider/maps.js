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
   active.drag?.remove();active.circle?.setMap(null);active.resize?.disconnect();active.me?.remove();active.drop?.remove();active.line?.setMap(null);
   canvas?.remove();active=null;
 }
 function center(a){
   if(!a.m||a.mode==='free')return;
   if(a.mode==='route'&&a.m.getRenderingType?.()==='VECTOR')a.m.setHeading?.(0);
   if(a.mode==='follow'&&a.here){
     a.m.panTo(xy(a.here));if(a.m.getZoom()<17)a.m.setZoom(17);
   }else fit(a.m,[...(a.path||[]),xy(a.pin),...(a.here?[xy(a.here)]:[])]);
 }
 function focusTrip(mode,notify){
   const a=active;if(!a)return;
   a.mode=mode;a.notify=notify;notify(mode);center(a);
 }
 async function trip(node,pin,info,notify){
   clear();const a=active={node,pin,info,notify,at:0,mode:'route'};
   try{
     await BGGoogle.ready();if(active!==a)return;
     if(!canvas){canvas=document.createElement('div');canvas.style.cssText='width:100%;height:100%'}
     node.append(canvas);
     tripView??=BGGoogle.create(canvas,xy(pin),16,{renderingType:'VECTOR'});
     a.m=tripView;a.m.setCenter(xy(pin));a.m.setZoom(16);
     a.drag=a.m.addListener('dragstart',()=>{a.mode='free';a.notify?.('free')});
     a.drop=mark(a.m,pin,'1','drop','Customer');
     if(window.ResizeObserver){
       a.resize=new ResizeObserver(()=>{if(active===a&&node.offsetWidth)center(a)});
       a.resize.observe(node);
     }
     if(a.here)update(a.here);
   }catch{if(active===a){info.textContent=tr('Map unavailable','ম্যাপ পাওয়া যায়নি');say(a,info.textContent)}}
 }
 const tr=(en,bn)=>document.documentElement.lang==='bn'?bn:en;
 const point=v=>({lat:typeof v.lat==='function'?v.lat():v.lat,lon:typeof v.lng==='function'?v.lng():v.lng});
 function buildRoute(r){
   const pts=r.path.map(point), cum=[0], turns=[];
   for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+distance(pts[i-1],pts[i])*1000);
   const length=cum.at(-1);
   if(!length)throw Error('Empty path');
   let meters=0;
   for(const leg of r.legs||[])for(const step of leg.steps||[]){
     if(step.instructions)turns.push({at:meters,label:step.instructions});
     meters+=Number(step.distanceMeters)||0;
   }
   return {pts,cum,length,turns,meters:r.distanceMeters,ms:r.durationMillis};
 }
 function locate(route,p,prior){
   const {pts,cum}=route,scale=111195*Math.cos(p.lat*Math.PI/180);
   let best={score:Infinity};
   for(let i=1;i<pts.length;i++){
     const a=pts[i-1],b=pts[i],x=(a.lon-p.lon)*scale,y=(a.lat-p.lat)*111195;
     const dx=(b.lon-a.lon)*scale,dy=(b.lat-a.lat)*111195;
     const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy||1)));
     const gap=Math.hypot(x+t*dx,y+t*dy);
     const at=(cum[i-1]+t*(cum[i]-cum[i-1]))/route.length*route.meters;
     const score=gap+Math.min(20,Math.abs(at-(prior||0))*.05);
     if(score<best.score)best={gap,at,score,bearing:(Math.atan2(dx,dy)*180/Math.PI+360)%360};
   }
   return best;
 }
 function say(a,msg){a.prompt=msg;a.guide?.(msg)}
 function guide(callback){
   const a=active;if(!a)return;
   a.guide=callback;
   if(callback)callback(a.prompt||tr('Waiting for GPS','GPS-এর অপেক্ষা'));
   else if(a.m?.getRenderingType?.()==='VECTOR')a.m.setHeading?.(0);
 }
 function follow(a,p,bearing){
   if(!a.guide||a.mode!=='follow')return;
   const heading=Number.isFinite(p.heading)&&p.speed>1.5?p.heading:bearing;
   if(a.m.getRenderingType?.()==='VECTOR'&&Number.isFinite(heading))a.m.setHeading(heading);
 }
 function progress(a,p){
   const r=a.route,pos=locate(r,p,a.progress);
   if(pos.gap>Math.max(45,p.accuracy*1.6)){
     a.offSince??=p.time;
     say(a,tr('Off route · checking GPS','রুটের বাইরে · GPS যাচাই চলছে'));
     a.info.textContent=tr('Route estimate paused','রুটের হিসাব স্থগিত');
     return p.time-a.offSince>=6500;
   }
   a.offSince=null;a.progress=pos.at;
   follow(a,p,pos.bearing);
   const left=Math.max(0,r.meters-pos.at),ms=r.ms*left/Math.max(1,r.meters);
   const eta=new Date(Date.now()+ms).toLocaleTimeString(tr('en-IN','bn-IN'),{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit'});
   const fmt=n=>n>=1000?(n/1000).toFixed(1)+tr(' km',' কিমি'):Math.round(n/5)*5+tr(' m',' মি');
   a.info.textContent=fmt(left)+' · ~'+Math.max(1,Math.ceil(ms/60000))+tr(' min · ETA ',' মিনিট · ')+eta;
   const next=r.turns.find(t=>t.at>pos.at+5);
   const current=r.turns.filter(t=>t.at<=pos.at+5).at(-1);
   if(current&&pos.at-current.at<14&&(!next||next.at-pos.at>35))say(a,current.label);
   else if(next)say(a,fmt(next.at-pos.at)+' · '+next.label);
   else say(a,tr('Follow route to delivery pin','রুট ধরে কাস্টমারের পিনে যান'));
   return false;
 }
 async function update(p){
   const a=active;if(!a)return;
   a.here=p;if(!a.m)return;
   if(!a.me){a.me=mark(a.m,p,'●','me','Rider');center(a)}
   else a.me.move(xy(p));
   if(a.mode==='follow')a.m.panTo(xy(p));
   if(Number.isFinite(p.accuracy)&&google.maps.Circle){
     a.circle??=new google.maps.Circle({map:a.m,clickable:false,strokeWeight:1,strokeColor:'#17775b',fillColor:'#178865',fillOpacity:.12});
     a.circle.setCenter(xy(p));a.circle.setRadius(p.accuracy);
   }
   if(!(p.accuracy<=50)||Date.now()-p.time>30000){
     a.offSince=null;say(a,tr('Weak GPS · check location','GPS দুর্বল · অবস্থান দেখুন'));return;
   }
   const km=distance(p,a.pin);
   if(km<.035&&p.accuracy<=35){
     say(a,tr('Near delivery pin · verify address','পিনের কাছে · ঠিকানা যাচাই করুন'));
     a.info.textContent=tr('Near delivery pin','ঠিকানার কাছে');
     a.line?.setMap(null);a.at=0;a.path=a.route=null;a.busy=false;return;
   }
   if(a.busy&&Date.now()-a.at<30000)return;
   if(a.busy){a.at=0;a.busy=false}
   if(a.route&&!progress(a,p))return;
   if(Date.now()-a.at<(a.route?30000:60000))return;
   const stamp=a.at=Date.now();a.busy=true;
   say(a,a.route?tr('Updating route…','নতুন রুট খোঁজা হচ্ছে…'):tr('Finding route…','রুট খোঁজা হচ্ছে…'));
   a.info.textContent=km.toFixed(2)+tr(' km · Direct distance',' কিমি · সরাসরি দূরত্ব');
   try{
     const {Route}=await google.maps.importLibrary('routes');
     if(active!==a||a.at!==stamp)return;
     const result=await Route.computeRoutes({origin:xy(p),destination:xy(a.pin),travelMode:'DRIVING',
       language:tr('en-IN','bn'),routingPreference:'TRAFFIC_UNAWARE',
       fields:['path','distanceMeters','durationMillis','legs']});
     if(active!==a||a.at!==stamp)return;
     const r=result.routes?.[0];
     if(!r?.path?.length||!Number.isFinite(r.distanceMeters)||!Number.isFinite(r.durationMillis))throw Error('No route');
     a.route=buildRoute(r);a.progress=0;a.offSince=null;
     a.line?.setMap(null);a.path=r.path;
     a.line=new google.maps.Polyline({map:a.m,path:a.path,strokeColor:'#126547',strokeWeight:6,strokeOpacity:.9});
     if(a.mode==='route')center(a);
     if(a.here.accuracy<=50)progress(a,a.here);
     else say(a,tr('Waiting for GPS','GPS-এর অপেক্ষা'));
   }catch{
     if(active===a&&a.at===stamp){
       a.line?.setMap(null);a.path=a.route=null;
       say(a,tr('Route unavailable · check address','রুট পাওয়া যায়নি · ঠিকানা দেখুন'));
       a.info.textContent=km.toFixed(2)+tr(' km · Direct distance only',' কিমি · সরাসরি দূরত্ব');
     }
   }finally{if(a.at===stamp)a.busy=false}
 }
 window.BGMaps={distance,plot,trip,update,clear,focusTrip,guide};
})();
