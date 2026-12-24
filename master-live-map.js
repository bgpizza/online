(()=>{
'use strict';
const stamp=v=>v?.toMillis?.()??NaN;
const valid=(lat,lng)=>Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180&&!!(lat||lng);
function gps(job,p,now){
 const age=Math.max(0,now-stamp(p?.at),now-stamp(p?.fix));
 if(!p||p.session!==job.session||!valid(p.lat,p.lng)||!Number.isFinite(age)||stamp(p.at)>now+30000||stamp(p.fix)>now+30000)
   return {label:'Waiting for GPS'};
 const seconds=Math.floor(age/1000);
 return {label:seconds<30?'Live':seconds<60?'Delayed':'Offline',seconds,
   pos:seconds<30?{lat:p.lat,lng:p.lng}:null};
}
function km(a,b){
 const rad=Math.PI/180;
 return 12742*Math.asin(Math.min(1,Math.hypot(Math.sin((a.lat-b.lat)*rad/2),
  Math.sqrt(Math.cos(a.lat*rad)*Math.cos(b.lat*rad))*Math.sin((a.lng-b.lng)*rad/2))));
}
let running=false;
document.addEventListener('click',event=>{
 const btn=event.target.closest('[data-track-ride]');
 if(!btn||running||firebase.auth().currentUser?.uid!==MASTER_UID)return;
 event.preventDefault();openMap(btn.dataset.trackRide);
});
function openMap(single){
 const db=firebase.firestore(),uid=firebase.auth().currentUser.uid;
 const dlg=document.createElement('dialog');dlg.id='dispatchLive';
 dlg.innerHTML=`<style>
 #dispatchLive{padding:0;border:0;border-radius:20px;width:min(1020px,96vw);max-width:96vw;max-height:94dvh;color:#173b32;background:#f5f8f6;overflow:auto;box-shadow:0 14px 60px #001a1440;margin:auto}
 #dispatchLive::backdrop{background:#001a14a8}
 #dispatchLive .dl-head{display:flex;align-items:center;gap:8px;padding:14px;background:#103e34;color:white}
 #dispatchLive .dl-head strong{flex:1;font-size:18px;color:white}
 #dispatchLive button,#dispatchLive a{border:0;cursor:pointer;padding:10px;border-radius:10px;background:#ffdb86;color:#143b31;text-decoration:none;font-weight:700;line-height:1.35;margin:0;min-height:42px;width:auto}
 #dispatchLive .dl-grid{display:grid;grid-template-columns:1fr 330px;height:min(69dvh,650px)}
 #dispatchLive .dl-map{min-height:0;min-width:0;background:#dce8df}
 #dispatchLive .dl-list{overflow:auto;padding:12px}
 #dispatchLive .dl-card{background:white;padding:14px;margin-bottom:10px;border-radius:14px;display:grid;gap:7px;border:2px solid transparent;overflow-wrap:anywhere}
 #dispatchLive .dl-card.selected{border-color:#138065}
 #dispatchLive .dl-note{padding:10px 16px;font-size:13px}
 #dispatchLive .dl-state{font-weight:bold;color:#95420b}
 #dispatchLive .dl-state.fresh{color:#087352}
 #dispatchLive .dl-actions{display:flex;gap:8px}
 #dispatchLive .dl-actions a{background:#0c604e;color:white}
 #dispatchLive .dl-pin{display:grid;place-items:center;min-width:30px;height:30px;border-radius:20px;background:#135a46;color:white;font:bold 15px sans-serif;box-shadow:0 1px 6px #0005;border:2px solid white;padding:0 4px}
 #dispatchLive .dl-pin.drop{background:#a54214}
 @media(max-width:720px){#dispatchLive .dl-grid{grid-template-columns:1fr;height:70dvh;grid-template-rows:38dvh 1fr}#dispatchLive .dl-head{padding:9px}}
 </style>
 <div class="dl-head"><strong id="dispatchTitle">Live rider map</strong><button type="button" class="dl-fit">Fit map</button><button type="button" class="dl-close">Close</button></div>
 <div class="dl-note" role="status">Connecting to dispatch…</div>
 <div class="dl-grid"><div class="dl-map" aria-label="Delivery map"></div><div class="dl-list"></div></div>`;
 dlg.setAttribute('aria-labelledby','dispatchTitle');
 const get=c=>dlg.querySelector('.dl-'+c),list=get('list'),canvas=get('map');
 document.body.append(dlg);dlg.showModal();running=true;
 const jobs=new Map(),names=new Map(),listeners=[];
 let manual=false,selected=single,map,loaded=false,dead=false,auto=true,drag,problem='',line,timer;
 const alive=()=>!dead&&firebase.auth().currentUser?.uid===uid;
 function erase(j){
   j.bike?.remove();j.drop?.remove();j.bike=j.drop=null;
   j.version++;j.pending=false;j.route=null;j.requested=0;
 }
 function remove(j){
   j.off.forEach(fn=>fn());erase(j);j.card.remove();jobs.delete(j.id);
   if(!single&&selected===j.id)selected='';
 }
 function close(){
   if(dead)return;dead=true;running=false;
   clearInterval(timer);listeners.forEach(fn=>fn());drag?.remove();line?.setMap(null);
   jobs.forEach(remove);dlg.close();dlg.remove();
 }
 get('close').onclick=close;dlg.onclose=close;
 function node(parent,tag,text){
   const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;
 }
 function marker(pos,index,drop){
   const el=document.createElement('div');el.className='dl-pin'+(drop?' drop':'');
   el.textContent=(drop?'':'🏍 ')+index;el.title=(drop?'Customer ':'Rider ')+index;
   return BGGoogle.pin(map,pos,el);
 }
 function card(id,job){
   const box=node(list,'div','');box.className='dl-card';
   const j={id,job,card:box,off:[],version:0,requested:0,title:node(box,'b',''),customer:node(box,'span',''),
     state:node(box,'span',''),detail:node(box,'small','')};
   const actions=node(box,'div','');actions.className='dl-actions';
   j.focus=node(actions,'button','Track');j.focus.type='button';
   j.focus.onclick=()=>{selected=!single&&selected===id?'':id;manual=false;auto=true;draw()};
   if(/^\+91\d{10}$/.test(job.phone))node(actions,'a','Call rider').href='tel:'+job.phone;
   jobs.set(id,j);
   for(const [collection,key] of [['riderStops','stop'],['riderLocations','point']]){
     const update=(data,error)=>{
       if(!alive()||jobs.get(id)!==j)return;
       if(key==='stop'||!data||data.session!==job.session)erase(j);
       j[key]=data;j[key+'Error']=error;draw();
     };
     j.off.push(db.collection(collection).doc(id).onSnapshot({includeMetadataChanges:true},
       snap=>update(snap.metadata.fromCache?null:snap.data(),snap.metadata.fromCache?'Reconnecting':''),
       ()=>update(null,'Data unavailable')));
   }
 }
 async function fetchRoad(j,from,to){
   const v=++j.version;j.requested=Date.now();j.pending=true;
   try{
     const {Route}=await google.maps.importLibrary('routes');
     if(!alive()||v!==j.version||selected!==j.id)return;
     const result=await Route.computeRoutes({origin:from,destination:to,travelMode:'DRIVING',
       routingPreference:'TRAFFIC_UNAWARE',fields:['path','distanceMeters','durationMillis']});
     const r=result.routes?.[0];
     if(!r?.path?.length||!Number.isFinite(r.distanceMeters)||!Number.isFinite(r.durationMillis))throw Error();
     if(alive()&&v===j.version)j.route={from,path:r.path,km:r.distanceMeters/1000,minutes:Math.max(1,Math.ceil(r.durationMillis/60000))};
   }catch{if(v===j.version)j.route=null}
   finally{if(alive()&&v===j.version){j.pending=false;draw()}}
 }
 function draw(){
   if(!alive())return;
   const now=Date.now(),bounds=[],riders=new Set();let index=0,road=null;
   for(const j of jobs.values()){
     const {job,stop}=j,focus=selected===j.id;
     if(!Number.isFinite(stamp(job.started))||now-stamp(job.started)>=7200000){remove(j);continue}
     index++;
     const state=gps(job,j.point,now),pos=state.pos;
     const pin=stop&&(stop.pin||BGRiderStop.pin(stop));
     const to=pin&&valid(pin.lat,pin.lon)?{lat:pin.lat,lng:pin.lon}:null;
     const visible=!selected||focus;
     j.card.classList.toggle('selected',focus);
     j.title.textContent=index+' · '+(names.get(job.phone)||job.phone||'Rider');
     j.customer.textContent='#'+(currentOrders.find(o=>(o.orderDocId||o.orderId)===j.id)?.orderId||j.id.slice(-6))+' · '+(stop?.name||'Customer');
     j.state.className='dl-state'+(pos?' fresh':'');
     j.state.textContent=(j.pointError||state.label)+(state.seconds==null?'':' · '+state.seconds+'s ago');
     j.focus.textContent=focus&&!single?'Show all':focus?'Recenter':'Track';
     if(pos)riders.add(job.phone);
     if(j.index!==index){j.bike?.remove();j.drop?.remove();j.bike=j.drop=null;j.index=index}
     if(!visible||!pos){j.bike?.remove();j.bike=null}
     if(!visible||!to){j.drop?.remove();j.drop=null}
     if(!pos&&j.requested){j.version++;j.requested=0;j.pending=false;j.route=null}
     if(visible&&map){
       if(to){if(!manual&&!j.drop)auto=true;bounds.push(to);j.drop??=marker(to,index,true)}
       if(pos){if(!manual&&(!j.bike||map.getBounds()?.contains(pos)===false))auto=true;bounds.push(pos);if(j.bike)j.bike.move(pos);else j.bike=marker(pos,index,false)}
     }
     j.detail.textContent=j.stopError||(!to?'Customer pin unavailable':!pos?'Waiting for a fresh position':km(pos,to).toFixed(2)+' km · straight line');
     if(map&&focus&&pos&&to){
       if(!document.hidden&&now-j.requested>=90000)fetchRoad(j,pos,to);
       if(j.route&&now-j.requested<90000&&!j.pending){
         road=j.route;
         j.detail.textContent=road.km.toFixed(2)+' km by road · ETA ~'+road.minutes+' min · estimated '+Math.floor((now-j.requested)/1000)+'s ago';
       }else j.detail.textContent+=j.pending?' · Getting road ETA…':' · Road ETA unavailable';
     }
   }
   if((line?.source||null)!==road){
     line?.setMap(null);line=null;
     if(road){line=new google.maps.Polyline({map,path:road.path,strokeColor:'#165e50',strokeWeight:5});line.source=road}
   }
   get('note').textContent=problem||(!loaded?'Connecting to dispatch…':!jobs.size?
     (single?'No active rider assigned to this order.':'No active deliveries.'):
     riders.size+' live riders · '+jobs.size+' deliveries · Green = rider, orange = customer · Rider pins hidden after 30s without GPS');
   if(map&&auto&&bounds.length){
     if(bounds.length===1){map.setCenter(bounds[0]);map.setZoom(16)}
     else{const b=new google.maps.LatLngBounds();bounds.forEach(p=>b.extend(p));map.fitBounds(b,42)}
     auto=false;
   }
 }
 get('fit').onclick=()=>{manual=false;auto=true;draw()};
 listeners.push(firebase.auth().onAuthStateChanged(u=>{if(u?.uid!==uid)close()}));
 listeners.push(db.collection('riderAccounts').onSnapshot(s=>{
   if(!alive())return;names.clear();s.forEach(d=>names.set(d.id,d.data().name));draw();
 },()=>{}));
 const query=db.collection('riderJobs');
 function fail(msg){
   if(dead)return;jobs.forEach(remove);problem=msg;draw();
 }
 listeners.push((single?query.doc(single):query).onSnapshot({includeMetadataChanges:true},s=>{
   if(!alive())return;
   if(s.metadata.fromCache)return fail('Reconnecting · positions hidden');
   problem='';loaded=true;
   const docs=single?(s.exists?[s]:[]):s.docs;
   const next=new Map(docs.map(d=>[d.id,d.data()]));
   for(const j of jobs.values())if(!next.has(j.id)||next.get(j.id).session!==j.job.session)remove(j);
   for(const [id,job] of next)if(job.session&&!jobs.has(id))card(id,job);
   auto=true;draw();
 },()=>fail('Rider assignments unavailable. Close and reopen to retry.')));
 BGGoogle.ready().then(()=>{
   if(!alive())return;
   map=BGGoogle.create(canvas,{lat:22.3908125,lng:88.2189375},13);
   map.setOptions({maxZoom:18});drag=map.addListener('dragstart',()=>{manual=true;auto=false});draw();
 }).catch(()=>{if(alive())canvas.textContent='Map unavailable. Rider status is shown in the list.'});
 timer=setInterval(draw,3000);
}
})();
