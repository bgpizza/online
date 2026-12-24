window.BGGoogle=(()=>{
 let loading;
 function ready(){
   if(window.google?.maps?.Map)return Promise.resolve(window.google.maps);
   if(loading)return loading;
   loading=new Promise((resolve,reject)=>{
     const script=document.createElement('script');
     const fail=()=>{clearTimeout(timer);loading=null;script.remove();reject(Error('Google Maps unavailable'))};
     const timer=setTimeout(fail,18000);
     window.__bgDeliveryReady=()=>{clearTimeout(timer);resolve(window.google.maps)};
     script.async=true;script.onerror=fail;
     script.src='https://maps.googleapis.com/maps/api/js?key=AIzaSyDInncTdHnbBl3jpN9yg5__L9N-nxc2pUc&loading=async&callback=__bgDeliveryReady&v=weekly';
     document.head.append(script);
   });
   return loading;
 }
 function create(node,center,zoom,options={}){
   return new google.maps.Map(node,{center,zoom,streetViewControl:false,mapTypeControl:false,fullscreenControl:false,gestureHandling:'cooperative',clickableIcons:false,...options});
 }
 function pin(map,position,element){
   const overlay=new google.maps.OverlayView();
   element.style.position='absolute';element.style.transform='translate(-50%,-50%)';
   overlay.onAdd=()=>overlay.getPanes().overlayMouseTarget.append(element);
   overlay.draw=()=>{
     const p=overlay.getProjection()?.fromLatLngToDivPixel(new google.maps.LatLng(position));
     if(p){element.style.left=p.x+'px';element.style.top=p.y+'px'}
   };
   overlay.onRemove=()=>element.remove();
   overlay.setMap(map);
   return {move(p){position=p;if(overlay.getProjection())overlay.draw()},remove(){overlay.setMap(null)}};
 }
 return {ready,create,pin};
})();
