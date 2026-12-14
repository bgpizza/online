window.RiderLedger=(host,phone,onStats)=>{
  const bn=!!onStats&&localStorage.getItem('bgLang')==='bn';
  const tr=(en,be)=>bn?be:en;
  const periods=bn?['আজ','সপ্তাহ','মাস','সব']:['Today','Week','Month','All'];
  host.innerHTML='<div class="period" style="grid-template-columns:repeat(4,1fr);gap:4px">'+periods.map(p=>'<button style="font-size:13px;padding:12px 0" type="button">'+p+'</button>').join('')+'</div><div class="figures"></div><p class="balance"></p><details><summary>'+tr('Collections & deposits','আদায় ও জমার হিসাব')+'</summary><div></div></details>';
  let index=0,rows=null,deposits=null;
  const day=t=>new Date(t+19800000).toISOString().slice(0,10);
  const money=n=>'₹'+(n/100).toLocaleString('en-IN',{maximumFractionDigits:2});
  const part=(r,m)=>r[m+'Paise']??(r.method===m?Math.round(r.amount*100):0);
  const buttons=host.querySelectorAll('button');
  const sum=(list,m)=>list.reduce((s,r)=>s+part(r,m),0);
  const details=host.querySelector('details');
  let lastDay,historyVersion=0,rendered='';
  details.addEventListener('toggle',()=>{if(details.open)draw()});
  function draw(){
    buttons.forEach((b,i)=>b.classList.toggle('selected',index===i));
    if(!rows||!deposits)return;
    const now=Date.now(),today=day(now),week=day(now-((new Date(now+19800000).getUTCDay()+6)%7)*86400000);
    lastDay=today;
    const from=[today,week,today.slice(0,7)+'-01',''][index];
    const list=rows.filter(r=>day(r.time)>=from);
    const cash=sum(list,'cash'),online=sum(list,'online'),commission=sum(list,'commission');
    const due=sum(rows,'cash')-deposits.reduce((s,r)=>s+r.paise,0);
    const current=rows.filter(r=>day(r.time)===today);
    onStats?.({count:current.length,total:money(sum(current,'cash')+sum(current,'online')),cash:money(sum(current,'cash')),online:money(sum(current,'online')),due:money(due),commission:money(sum(current,'commission'))});
    const grid=host.querySelector('.figures');grid.replaceChildren();
    for(const [label,value] of [[tr('Delivered','ডেলিভারি'),list.length],[tr('Total','মোট'),money(cash+online)],[tr('Cash','নগদ'),money(cash)],[tr('Online','অনলাইন'),money(online)],[tr('Commission','কমিশন'),money(commission)],[tr('Deposited','জমা'),money(deposits.filter(r=>day(r.time)>=from).reduce((s,r)=>s+r.paise,0))]]){
      const cell=document.createElement('div'),b=document.createElement('b');
      b.textContent=value;cell.append(label,b);grid.append(cell);
    }
    host.querySelector('.balance').textContent=tr('Cash due to shop · All time ','দোকানে জমা বাকি · মোট ')+money(due);
    const key=[historyVersion,index,today].join('/');
    if(!details.open||key===rendered)return;
    rendered=key;
    const history=host.querySelector('details div');history.replaceChildren();
    const fragment=document.createDocumentFragment();
    for(const r of [...list,...deposits.filter(r=>day(r.time)>=from)].sort((a,b)=>b.time-a.time)){
      const line=document.createElement('p');
      line.textContent=day(r.time)+' · '+(r.paise?tr('Deposited ','জমা ')+money(r.paise):'#'+r.id.slice(-6)+' · '+(r.method==='split'?'Cash '+money(part(r,'cash'))+' + Online '+money(part(r,'online')):r.method+' '+money(Math.round(r.amount*100))));
      fragment.append(line);
    }
    history.append(fragment);
  }
  buttons.forEach((b,i)=>b.onclick=()=>{index=i;draw()});
  function watch(name,set){
    let q=db.collection(name);if(phone)q=q.where('phone','==',phone);
    return q.onSnapshot({includeMetadataChanges:true},s=>{
      if(s.metadata.fromCache)return;
      historyVersion++;
      set(s.docs.map(d=>{const data=d.data();return {...data,id:d.id,time:data.completed.toMillis()}}));draw();
    },()=>host.querySelector('.balance').textContent=tr('Report unavailable','হিসাব পাওয়া যায়নি'));
  }
  const a=watch('riderReceipts',v=>rows=v),b=watch('riderSettlements',v=>deposits=v);
  const tick=setInterval(()=>{if(lastDay!==day(Date.now()))draw()},60000);
  return ()=>{a();b();clearInterval(tick)};
};