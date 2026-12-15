importScripts('https://www.gstatic.com/firebasejs/12.2.1/firebase-app-compat.js','https://www.gstatic.com/firebasejs/12.2.1/firebase-messaging-compat.js','./firebase-config.js');
try { if (self.FIREBASE_CONFIG && !firebase.apps.length) firebase.initializeApp(self.FIREBASE_CONFIG); } catch(e) { console.warn('Firebase SW init failed',e); }

const CACHE = 'bake-grill-pwa-yellow-icon-v1';
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => (k.startsWith('bake-grill-pwa-') || /^bake-grill-(?:order-reliability|clear-cart|mobile-track|strip-stock|cart-selection)-v1$/.test(k)) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const req=event.request;
  if(req.method!=='GET') return;
  const url=new URL(req.url);
  // Immutable Firebase SDK distribution files only. API responses stay network-only.
  if(req.destination==='script'&&req.mode==='cors'&&url.origin==='https://www.gstatic.com'&&
    /^\/firebasejs\/12\.2\.1\/firebase-(app|app-check|auth|firestore|functions|messaging)-compat\.js$/.test(url.pathname)&&!url.search){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE).catch(()=>null);
      if(!cache)return fetch(req);
      const hit=await cache.match(req);
      if(hit)return hit;
      const response=await fetch(req);
      if(response.ok&&response.type==='cors'&&response.headers.get('content-type')?.includes('javascript')){
        event.waitUntil(cache.put(req,response.clone()).catch(()=>{}));
      }
      return response;
    })());
    return;
  }
  if(url.origin!==self.location.origin) return;
  const path=url.pathname;
  // Only the public rider shell is reusable. Never cache order data or auth responses.
  if(req.mode==='navigate'&&(path==='/rider/'||path==='/rider/index.html')){
    const shell=new URL('/rider/index.html?release=49',url.origin).href;
    const cachePromise=caches.open(CACHE);
    let save;
    const fresh=fetch(req).then(response=>{
      if(response.ok&&!response.redirected&&response.headers.get('content-type')?.includes('text/html')){
        const copy=response.clone();
        save=cachePromise.then(c=>c.put(shell,copy)).catch(()=>{});
      }
      return response;
    });
    event.waitUntil(fresh.then(()=>save,()=>{}));
    event.respondWith((async()=>{
      const cache=await cachePromise;
      const cached=await cache.match(shell)||await cache.match(new URL("/rider/index.html",url.origin).href,{ignoreSearch:true});
      if(cached&&!url.searchParams.has('v')&&!url.searchParams.has('job')&&req.cache!=='reload'&&req.cache!=='no-cache'){
        return Promise.race([fresh.catch(()=>cached),new Promise(resolve=>setTimeout(()=>resolve(cached),1100))]);
      }
      if(!cached||url.searchParams.has('v'))return fresh.catch(()=>cached||Response.error());
      if(req.cache==='reload'||req.cache==='no-cache')return fresh.catch(()=>cached);
      return cached;
    })());
    return;
  }
  const isStatic=/\.(?:js|css|png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(path);
  if(isStatic){
    const versioned = url.searchParams.has('v');
    const refresh = async cache => {
      const response = await fetch(req);
      if(response.ok && response.type !== 'opaque'){
        const copy = response.clone();
        event.waitUntil(cache.put(req,copy).catch(error=>console.warn('Static cache skipped:',path,error)));
      }
      return response;
    };
    event.respondWith((async()=>{
      const cache = await caches.open(CACHE);
      const cached = await cache.match(req);
      if(!cached)return refresh(cache);
      if(!versioned)event.waitUntil(refresh(cache).catch(()=>{}));
      return cached;
    })());
    return;
  }
  if(req.mode!=='navigate' && !path.endsWith('.webmanifest'))return;
  // Limit how long a repeat visit waits for the network when an offline copy is available.
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const cached=await cache.match(req,{ignoreSearch:req.mode==='navigate'});
    const controller=new AbortController();
    const timer=cached?setTimeout(()=>controller.abort(),2500):null;
    try{
      const response=await fetch(req,{signal:controller.signal});
      if(response.ok && response.type!=='opaque'){
        const copy=response.clone();
        event.waitUntil(cache.put(req,copy).catch(error=>console.warn('Document cache skipped:',path,error)));
      }
      return response;
    }catch(error){if(cached)return cached;throw error;}
    finally{clearTimeout(timer);}
  })());
});

if (typeof firebase !== 'undefined' && firebase.messaging) {
  try {
    const messaging = firebase.messaging();
    messaging.onBackgroundMessage(payload => {
      const data = payload.data || {};
      const n = payload.notification || {};
      const orderId = data.orderId || '';
      if(data.type==='RIDER_ISSUE')return self.registration.showNotification('Bake & Grill · Rider needs help',{
        body:data.body,tag:'rider-help-'+data.orderId,icon:'./assets/icon-192.png',data:{url:'./master.html'}
      });
      if(data.type==='RIDER_READY')return self.registration.showNotification('Bake & Grill • Ready for pickup',{
        body:'Collect the order, then tap Out for Delivery.',icon:'/rider/scooter-192.png',data:{url:'./rider/'}
      });
      if(data.type==='RIDER_DISPATCH'||data.type==='RIDER_UPCOMING'){
        return self.registration.showNotification(data.type==='RIDER_UPCOMING'?'Bake & Grill • New order':'Bake & Grill • Delivery assigned',{
          body:'Open your rider inbox to see assigned orders.',icon:'/rider/scooter-192.png',data:{url:'./rider/'}
        });
      }
      if (data.type === 'OFFER_PUSH' && data.offerId && data.title) {
        return self.registration.showNotification(data.title, {
          body: data.body || '', icon:'./assets/icon-192.png?v=yellow-icon-v1', badge:'./assets/icon-192.png?v=yellow-icon-v1',
          tag:'bake-grill-offer-' + data.offerId, data:{url:'./#categories'}
        });
      }
      if (data.type === 'TEST_PUSH') {
        return self.registration.showNotification(data.title || 'Bake & Grill — Test Notification', {
          body: data.body || 'Push notifications are connected on this Master device.',
          icon: './assets/icon-192.png?v=yellow-icon-v1', badge: './assets/icon-192.png?v=yellow-icon-v1',
          tag: 'bake-grill-push-test', data: {url:'./master.html'}
        });
      } else if (data.type === 'NEW_ORDER') {
        return self.registration.showNotification(data.title || n.title || `🚨 NEW ORDER #${orderId}`, {
          body: data.body || n.body || 'A new Bake & Grill order has arrived. Open Master to accept it.',
          icon: n.icon || './assets/icon-192.png?v=yellow-icon-v1', badge: n.badge || './assets/icon-192.png?v=yellow-icon-v1',
          requireInteraction: true, vibrate: [500,200,500,200,1000],
          tag: `bake-grill-new-order-${orderId}`, data: {url:'./master.html', orderId}
        });
      } else if (data.status || n.title || n.body) {
        return self.registration.showNotification(data.title || n.title || 'Bake & Grill order update', {
          body: data.body || n.body || `Your order status is now ${data.status || 'updated'}.`,
          icon: n.icon || './assets/icon-192.png?v=yellow-icon-v1', badge: n.badge || './assets/icon-192.png?v=yellow-icon-v1',
          tag: `bake-grill-order-${orderId || 'update'}`, renotify:true,
          data: {url: orderId ? `./track.html?order=${encodeURIComponent(orderId)}` : './track.html', orderId}
        });
      }
    });
  } catch(e) { console.warn('Firebase messaging SW unavailable',e); }
}

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || './master.html', self.location.origin).href;
  event.waitUntil((async()=>{
    const targetPath=new URL(url).pathname;
    const targetIsMaster=targetPath==='/master.html';
    const windows=await clients.matchAll({type:'window',includeUncontrolled:true});
    if(targetPath==='/rider/'){
      const rider=windows.find(item=>{
        const u=new URL(item.url);
        return ['/rider/','/rider/index.html'].includes(u.pathname)&&!u.searchParams.has('job')&&!u.hash;
      });
      if(rider){
        try{await rider.focus();rider.postMessage({type:'BG_OPEN_RIDER_ORDERS'});return}catch{}
      }
    }
    const client=windows.find(item=>item.url===url) ||
      windows.find(item=>{
        const path=new URL(item.url).pathname;
        if(targetPath==='/rider/')return path==='/rider/'&&!new URL(item.url).search&&!new URL(item.url).hash;
        return targetIsMaster ? path==='/master.html' : ['/', '/index.html', '/track.html'].includes(path);
      });
    if(client && 'focus' in client){
      try{
        const destination=client.url===url ? client : await client.navigate(url);
        if(destination){await destination.focus();return;}
      }catch(error){
        console.warn('Bake & Grill notification navigation:',error);
      }
    }
    await clients.openWindow(url);
  })());
});
