// BG Register Link 20261215
function bgTarget(){
  if(!['http://127.0.0.1:38673','http://127.0.0.1:38743'].includes(location.origin))return false;
  if(typeof configuredBridge!=='function')return true;
  try{const url=new URL(configuredBridge());return url.origin==='https://bakeandgrill.in'&&url.pathname==='/pos-connect.html'&&shop().webProject==='bake-grill'}catch{return false}
}
function savedAutoRegisterKey(){
  try{const key=localStorage.getItem('bgAutoRegister');return bgTarget()&&/^[a-f0-9]{64}$/.test(key)?key:''}catch{return ''}
}
let nextPairTry=0;
function restoreWebsite(){
  if(!webSession&&!webPair&&!isOffline()&&savedAutoRegisterKey()&&Date.now()>=nextPairTry)webLogin(true);
}
function webLogin(auto=false){
  auto=auto===true;
  if(!bgTarget()){if(!auto)notify('Use the Bake & Grill website bridge and bake-grill project on this Windows register.');return;}
  if(webSession||isOffline()||(!auto&&!isOwner())||(auto&&!savedAutoRegisterKey()))return;
  closeWebPair();
  const random=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,'0')).join('');
  const nonce=random(16),registerKey=savedAutoRegisterKey()||random(32),origin='https://bakeandgrill.in';
  const popup=window.open(origin+'/pos-connect.html?pair=5#'+nonce,'bgPosConnect-'+nonce,'popup,width=520,height=660');
  nextPairTry=Date.now()+60000;
  if(!popup){
    webMessage='Allow pop-ups for this register to restore Master sync.';
    if(auto)document.addEventListener('click',()=>{if(!webPair&&!webSession&&savedAutoRegisterKey())webLogin(true)},{once:true,capture:true});
    if(posSession)notify(webMessage);
    return;
  }
  if(!auto)show('Connect Website Orders','<p>Match code <strong>'+nonce.slice(-6).toUpperCase()+'</strong>. Select Remember on this private register to keep syncing after PIN logout. Keep both windows open.</p><p id="webPairStatus">Waiting for Master…</p>');
  const hello=()=>{
    if(webPair?.nonce!==nonce)return;
    if(popup.closed||(auto&&Date.now()-started>40000)){stopWebsite(false);return}
    popup.postMessage({type:'bg-pos-hello',nonce,registerKey,auto},origin);
  };
  const started=Date.now();
  webPair={window:popup,origin,nonce,registerKey,auto,timer:setInterval(hello,1000)};
  hello();
}
function webDisconnect(){
  if(!isOwner())return;
  stopWebsite(true);
}
function stopWebsite(forget){
  if(forget){
    try{localStorage.removeItem('bgAutoRegister')}catch{}
    if(webPair&&!webPair.window.closed){
      const old=webPair;
      clearInterval(old.timer);webPair=null;
      old.window.postMessage({type:'bg-pos-forget',nonce:old.nonce},old.origin);
      setTimeout(()=>old.window.close(),4000);
    }
  }
  clearInterval(webTimer);clearInterval(webStockHeartbeat);clearTimeout(webStockTimer);
  webSession=null;closeWebPair();webOrders=[];webMessage='Disconnected.';webStockStatus='Stock sync paused.';webReceiptMessage='';
  if(posSession&&page==='website')render();
}
window.addEventListener('online',()=>{nextPairTry=0;restoreWebsite();if(webSession)queueWebsiteStock()});
setInterval(restoreWebsite,30000);
