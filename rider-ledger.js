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
  const insights=document.createElement('section'),settlements=document.createElement('details');
  if(onStats){
    insights.className='insights';settlements.className='deposits';
    details.before(insights,settlements);
  }
  function report(list,from,today,commission){
    const start=Date.parse(today+'T00:00:00Z'),bins=[];
    if(index===0){
      for(let i=0;i<24;i+=4)bins.push({key:i,label:String(i).padStart(2,'0')+':00'});
    }else if(index===1){
      for(let i=0;i<7;i++){
        const key=new Date(Date.parse(from+'T00:00:00Z')+86400000*i).toISOString().slice(0,10);
        if(key>today)break;
        bins.push({key,label:new Date(key).toLocaleDateString(bn?'bn-IN':'en-IN',{weekday:'short',timeZone:'UTC'})});
      }
    }else if(index===2){
      for(let d=1;d<=Number(today.slice(-2));d+=7)bins.push({key:d,label:d+'–'+Math.min(d+6,Number(today.slice(-2)))});
    }else{
      const m=new Date(start);
      for(let i=5;i>=0;i--){
        const d=new Date(Date.UTC(m.getUTCFullYear(),m.getUTCMonth()-i,1));
        bins.push({key:d.toISOString().slice(0,7),label:d.toLocaleDateString(bn?'bn-IN':'en-IN',{month:'short',timeZone:'UTC'})});
      }
    }
    const buckets=new Map(bins.map(b=>[b.key,Object.assign(b,{amount:0,count:0})]));
    for(const r of list){
      const key=index===0?4*Math.floor(new Date(r.time+19800000).getUTCHours()/4):index===1?r.date:index===2?1+7*Math.floor((Number(r.date.slice(-2))-1)/7):r.date.slice(0,7);
      const b=buckets.get(key);if(b){b.amount+=part(r,'commission');b.count++}
    }
    insights.replaceChildren();
    const add=(tag,value,parent=insights)=>{const n=document.createElement(tag);n.textContent=value;parent.append(n);return n};
    add('strong',tr('Earnings','আয়')+' · '+(index===3?tr('Last 6 months','শেষ ৬ মাস'):periods[index]));
    const max=Math.max(1,...bins.map(b=>b.amount));
    for(const b of bins){
      const row=add('div','');add('span',b.label,row);
      const bar=add('meter','',row);bar.max=max;bar.value=b.amount;bar.setAttribute('aria-label',b.label+' '+money(b.amount));
      add('b',money(b.amount),row);add('span','× '+b.count,row);
    }
    add('small',tr('Commission × deliveries · IST','কমিশন ও ডেলিভারি · ভারতীয় সময়'));
    const days=new Set(list.map(r=>r.date)).size;
    add('p',periods[index]+' · '+tr('Avg. per order ','অর্ডার পিছু গড় ')+(list.length?money(Math.round(commission/list.length)):'—')+' · '+tr('Active days ','কর্মদিবস ')+days);
    const paid=deposits.filter(r=>r.date>=from).sort((a,b)=>b.time-a.time);
    settlements.replaceChildren();add('summary',tr('Cash deposits','নগদ জমা')+' · '+paid.length,settlements);
    if(!paid.length)add('p',tr('No deposits this period','এই সময়ে জমা নেই'),settlements);
    let limit=0;
    function more(){
      for(const r of paid.slice(limit,limit+20))add('p',new Date(r.time).toLocaleString(bn?'bn-IN':'en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'})+' · '+money(r.paise),settlements);
      limit+=20;
      if(limit<paid.length){const next=add('button',tr('Show more','আরও দেখুন'),settlements);next.onclick=()=>{next.remove();more()}}
    }
    more();
  }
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
    if(onStats)report(list,from,today,commission);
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
