(()=>{
 const panel=document.createElement('dialog');panel.className='bgRide';
 panel.innerHTML=`<button id="rClose">Close</button><small>BAKE & GRILL / DISPATCH</small><h2>Riders & collections</h2><button type="button" class="primary" data-track-ride="">Live Map · All deliveries</button>
 <select id="rSelect" aria-label="Rider account"></select><p id="rAuto"></p><div id="rFigures"></div>
 <section><label>Rider name<input maxlength="50" id="rName"></label><label>Mobile number<input id="rPhone" type="tel" maxlength="10" placeholder="10 digits"></label>
 <label>Commission per future delivery (₹)<input type="number" min="0" step="0.01" id="rRate"></label><button class="primary" id="rSave">Save as direct dispatch fallback</button><button id="rEdit">Save without changing default</button>
 <div class="period"><button id="rPause">Pause</button><button class="danger" id="rRemove">Remove</button></div>
 <button id="rOff">Clear direct dispatch fallback</button></section>
 <details id="rDeposit"><summary>Record cash received by shop</summary><input id="rAmount" type="number" min="0.01" step="0.01" placeholder="Cash handed in (₹)"><button id="rBank">Record deposit</button></details><details><summary>Shop payment QR</summary><input aria-label="Shop UPI ID" id="rUpi"><button id="rPay">Update UPI ID</button></details>
 <p>Totals include completed rider collections recorded here. Online payments are manually confirmed. History stays after removal.</p>`;
 document.body.append(panel);
 const el=id=>panel.querySelector('#r'+id);
 const config=()=>db.doc('dispatchConfig/defaultRider'),pay=()=>db.doc('dispatchConfig/payment');
 const account=p=>db.collection('riderAccounts').doc(p);
 let rows=[],off,auto;
 el('Close').onclick=()=>panel.close();
 panel.onclose=()=>{off?.();panel.querySelector('#rFigures').replaceChildren()};
 function select(){
   const p=el('Select').value,r=rows.find(x=>x.id===p);
   el('Deposit').hidden=!r;el('Amount').value='';
   el('Rate').value=r?.commissionPaise!=null?r.commissionPaise/100:'';
   el('Phone').disabled=!!r;el('Phone').value=r?p.slice(-10):'';el('Name').value=r?.name||'';
   el('Pause').textContent=r?.active?'Pause':'Resume';
   el('Pause').disabled=el('Remove').disabled=!r;
   el('Auto').textContent='Ready orders go to all online riders • Direct dispatch fallback • '+(auto||'Off');
   if(r)el('Auto').textContent+=(r.onDuty===false?' • Off duty':' • On duty')+' • '+(r.lastAlert||'No alert sent yet');
   const selected=p||auto;
   if(selected)db.collection('riderDevices').doc(selected).get({source:'server'}).then(s=>{
     if(el('Select').value===p)el('Auto').textContent+=s.data()?.token?' • Push registered':' • No device yet. Open /rider/ and enable alerts.';
   }).catch(()=>{});
   off?.();el('Figures').replaceChildren();off=RiderLedger(el('Figures'),r?p:null);
 }
 async function refresh(choice){
   const [list,cfg,qr]=await Promise.all([db.collection('riderAccounts').get({source:'server'}),config().get({source:'server'}),pay().get({source:'server'})]);
   if(!panel.open)return;
   rows=list.docs.map(d=>({...d.data(),id:d.id}));auto=cfg.data()?.phone;
   el('Upi').value=qr.data()?.upi||'8240266267@okbizaxis';
   el('Select').replaceChildren(new Option('All riders / Add rider',''));
   for(const r of rows)el('Select').add(new Option(r.name+' • '+r.id.slice(-10)+(r.active?'':' • Paused'),r.id));
   if(rows.some(r=>r.id===choice))el('Select').value=choice;
   select();
   if(auto&&!rows.some(r=>r.id===auto)){
     el('Phone').value=auto.slice(-10);
     el('Auto').textContent+=' • Account missing. Confirm number and Save as direct dispatch fallback.';
   }
 }
 el('Select').onchange=select;
 const run=fn=>async()=>{try{await fn()}catch(e){alert(e.message||'Update failed. Check connection.')}};
 document.querySelector('#defaultRider').onclick=run(async()=>{panel.showModal();await refresh()});
 async function save(assign){
   const n=el('Phone').value.trim(),phone='+91'+n,name=el('Name').value.trim()||'Rider '+n.slice(-4);
   if(!/^[6-9]\d{9}$/.test(n))return alert('Enter a valid mobile number.');
   if(!confirm('Enable '+phone+(assign?' as fallback for direct dispatch only?':' as a rider?')))return;
   const rate=el('Rate').value.trim();
   if(rate&&!/^\d+(?:\.\d{1,2})?$/.test(rate))return alert('Check commission.');
   const b=db.batch();b.set(account(phone),{name,active:true,...(rate?{commissionPaise:Math.round(Number(rate)*100)}:{})},{merge:true});
   if(assign)b.set(config(),{phone});
   await b.commit();await refresh(phone);
 }
 el('Save').onclick=run(()=>save(true));el('Edit').onclick=run(()=>save(false));
 el('Off').onclick=run(async()=>{await config().delete();await refresh()});
 for(const action of ['Pause','Remove'])el(action).onclick=run(async()=>{
   const p=el('Select').value,r=rows.find(x=>x.id===p);
   if(!r||!confirm(el(action).textContent+' '+p+'?'))return;
   const remove=action==='Remove',disable=remove||r.active;
   const jobs=disable?await db.collection('riderJobs').where('phone','==',p).get({source:'server'}):null;
   if(jobs?.size&&!confirm('Unassign '+jobs.size+' open deliveries? Reassign these from Orders.'))return;
   const b=db.batch();
   if(remove)b.delete(account(p));else b.update(account(p),{active:!r.active});
   if(disable){
     if(auto===p)b.delete(config());
     b.delete(db.collection('riderDevices').doc(p));
     jobs.forEach(j=>{for(const n of ['riderJobs','riderLocations','riderStops'])b.delete(db.collection(n).doc(j.id))});
   }
   await b.commit();await refresh(p);
 });
 el('Bank').onclick=run(async()=>{
   const phone=el('Select').value,raw=el('Amount').value.trim();
   if(!phone||!/^\d+(?:\.\d{1,2})?$/.test(raw)||Number(raw)<=0)return alert('Select rider and amount.');
   if(!confirm('Confirm the shop physically received ₹'+raw+' from '+phone+'?'))return;
   const button=el('Bank');button.disabled=true;
   try{
     const keyName='bgDeposit:'+phone+':'+raw;
     const key=sessionStorage.getItem(keyName)||crypto.randomUUID();sessionStorage.setItem(keyName,key);
     await firebase.app().functions('us-central1').httpsCallable('settleRiderV1')({key,phone,paise:Math.round(Number(raw)*100)});
     sessionStorage.removeItem(keyName);el('Amount').value='';alert('Deposit recorded.');
   }finally{button.disabled=false}
 });
 el('Pay').onclick=run(async()=>{
   const upi=el('Upi').value.trim();
   if(!/^[a-zA-Z0-9._-]{2,100}@[a-zA-Z0-9.-]{2,60}$/.test(upi))return alert('Invalid UPI ID');
   if(confirm('Use '+upi+' for delivery payments?')){await pay().set({upi});alert('UPI ID saved.');}
 });
})();
