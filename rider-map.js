window.deliveryMap=(()=>{
 let current,off,timer;
 return id=>{
   if(current===id)return;
   current=id;off?.();clearInterval(timer);
   const box=document.getElementById('riderMap');
   box.replaceChildren();box.hidden=true;
   if(!id)return;
   const label=document.createElement('p'),map=document.createElement('iframe');
   map.title='Delivery rider position';map.style='width:100%;height:245px;border:0;border-radius:16px';map.referrerPolicy='no-referrer';
   box.append(label,map);
   let point,online=false,last='';
   function render(){
     const age=Date.now()-(point?.fix?.toMillis()||0);
     const valid=Number.isFinite(point?.lat)&&Number.isFinite(point?.lng);
     box.hidden=!valid;
     map.hidden=!online||age>60000||age< -30000||!valid;
     if(map.hidden){label.textContent='Rider location paused • Waiting for a fresh GPS update';map.removeAttribute('src');last='';return;}
     label.textContent='Rider location • Updated '+new Date(point.at.toMillis()).toLocaleTimeString();
     const {lat:y,lng:x}=point;
     const url='https://www.openstreetmap.org/export/embed.html?layer=mapnik&bbox='+[x-.007,y-.005,x+.007,y+.005].join(',')+'&marker='+y+','+x;
     if(last!==url)map.src=last=url;
   }
   timer=setInterval(render,5000);
   off=db.collection('riderLocations').doc(id).onSnapshot({includeMetadataChanges:true},s=>{
     if(current!==id)return;
     online=!s.metadata.fromCache;point=s.data();render();
   },()=>{if(current===id){point=null;render();}});
 };
})();