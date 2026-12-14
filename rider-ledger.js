window.RiderLedger=(host,phone,onStats)=>{
  const bn=!!onStats&&localStorage.getItem('bgLang')==='bn';
  const tr=(en,be)=>bn?be:en;
  const periods=bn?['আজ','সপ্তাহ','মাস','সব']:['Today','Week','Month','All'];
  host.innerHTML='<div class="period" style="grid-template-columns:repeat(4,1fr);gap:4px">'+periods.map(p=>'<button style="font-size:13px;padding:12px 0" type="button">'+p+'</button>').join('')+'</div><div class="figures"></div><p class="balance"></p><details><summary>'+tr('Collections & deposits','আদায় ও জমার হিসাব')+'</summary><div></div></details>';
  let index=0,rows=null,deposits=null;
  const day=t=>new Date(t+19800000).toISOString().slice(0,10);
  const format=new Intl.NumberFormat('en-IN',{maximumFractionDigits:2});
  const money=n=>'₹'+format.format(n/100);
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
    const list=rows.filter(r=>r.date>=from);
    const cash=sum(list,'cash'),online=sum(list,'online'),commission=sum(list,'commission');
    const due=sum(rows,'cash')-deposits.reduce((s,r)=>s+r.paise,0);
    const current=index===0?list:rows.filter(r=>r.date===today);
    onStats?.({count:current.length,total:money(sum(current,'cash')+sum(current,'online')),cash:money(sum(current,'cash')),online:money(sum(current,'online')),due:money(due),commission:money(sum(current,'commission'))});
    const grid=host.querySelector('.figures');grid.replaceChildren();
    for(const [label,value] of [[tr('Delivered','ডেলিভারি'),list.length],[tr('Total','মোট'),money(cash+online)],[tr('Cash','নগদ'),money(cash)],[tr('Online','অনলাইন'),money(online)],[tr('Commission','কমিশন'),money(commission)],[tr('Deposited','জমা'),money(deposits.filter(r=>r.date>=from).reduce((s,r)=>s+r.paise,0))]]){
      const cell=document.createElement('div'),b=document.createElement('b');
      b.textContent=value;cell.append(label,b);grid.append(cell);
    }
    host.querySelector('.balance').textContent=tr('Cash due to shop · All time ','দোকানে জমা বাকি · মোট ')+money(due);
    const key=[historyVersion,index,today].join('/');
    if(!details.open||key===rendered)return;
    rendered=key;
    const history=host.querySelector('details div');history.replaceChildren();
    const all=[...list,...deposits.filter(r=>r.date>=from)].sort((a,b)=>b.time-a.time);
    let offset=0;
    function more(){
    const fragment=document.createDocumentFragment();
    for(const r of all.slice(offset,offset+40)){
      const line=document.createElement('p');
      line.textContent=r.date+' · '+(r.paise?tr('Deposited ','জমা ')+money(r.paise):'#'+r.id.slice(-6)+' · '+(r.method==='split'?'Cash '+money(part(r,'cash'))+' + Online '+money(part(r,'online')):r.method+' '+money(Math.round(r.amount*100))));
      if(part(r,'online')>0&&r.upiReview?.verified)line.textContent+=tr(' · Checked by shop',' · দোকান যাচাই করেছে');
      fragment.append(line);
    }
    offset+=40;
    if(offset<all.length){
      const next=document.createElement('button');next.type='button';
      next.textContent=tr('Show more','আরও দেখুন');
      next.onclick=()=>{next.remove();more()};
      fragment.append(next);
    }
    history.append(fragment);
    }
    more();
  }
  buttons.forEach((b,i)=>b.onclick=()=>{index=i;draw()});
  function watch(name,set){
    let q=db.collection(name);if(phone)q=q.where('phone','==',phone);
    const records=new Map();
    let initialized=false;
    return q.onSnapshot({includeMetadataChanges:true},s=>{
      if(s.metadata.fromCache){initialized=false;records.clear();return}
      function put(d){
        const data=d.data(),time=data.completed.toMillis();
        records.set(d.id,{...data,id:d.id,time,date:day(time)});
      }
      if(!initialized){s.docs.forEach(put);initialized=true}
      else{
        const changes=s.docChanges();
        if(!changes.length)return;
        for(const c of changes)if(c.type==='removed')records.delete(c.doc.id);else put(c.doc);
      }
      historyVersion++;
      set([...records.values()]);draw();
    },()=>host.querySelector('.balance').textContent=tr('Report unavailable','হিসাব পাওয়া যায়নি'));
  }
  const a=watch('riderReceipts',v=>rows=v),b=watch('riderSettlements',v=>deposits=v);
  const tick=setInterval(()=>{if(lastDay!==day(Date.now()))draw()},60000);
  return ()=>{a();b();clearInterval(tick)};
};