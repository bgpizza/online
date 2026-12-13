window.RiderLedger=(host,phone)=>{
  host.innerHTML='<div class="period"><button type="button">Today</button><button type="button">All time</button></div><div class="figures"></div><details><summary>Collection history</summary><div></div></details>';
  let today=true,rows=[];
  const day=t=>new Date(t+19800000).toISOString().slice(0,10);
  const money=n=>'₹'+(n/100).toLocaleString('en-IN',{maximumFractionDigits:2});
  const buttons=host.querySelectorAll('button');
  function draw(){
    buttons[0].classList.toggle('selected',today);buttons[1].classList.toggle('selected',!today);
    const list=rows.filter(r=>!today||day(r.time)===day(Date.now()));
    const part=(r,m)=>r[m+'Paise']??(r.method===m?Math.round(r.amount*100):0);
    const sum=m=>list.reduce((s,r)=>s+part(r,m),0);
    const cash=sum('cash'),online=sum('online');
    const grid=host.querySelector('.figures');grid.replaceChildren();
    for(const [label,value] of [['Delivered',list.length],['Total',money(cash+online)],['Cash',money(cash)],['Online',money(online)]]){
      const cell=document.createElement('div'),b=document.createElement('b');
      b.textContent=value;cell.append(label,b);grid.append(cell);
    }
    const history=host.querySelector('details div');history.replaceChildren();
    for(const r of list){
      const line=document.createElement('p');
      line.textContent=day(r.time)+' • #'+r.id.slice(-6)+' • '+(r.method==='split'?'Cash '+money(part(r,'cash'))+' + Online '+money(part(r,'online')):r.method)+' • '+money(Math.round(r.amount*100));
      history.append(line);
    }
  }
  buttons[0].onclick=()=>{today=true;draw()};buttons[1].onclick=()=>{today=false;draw()};
  let query=db.collection('riderReceipts');
  if(phone)query=query.where('phone','==',phone);
  const tick=setInterval(draw,60000);
  const off=query.onSnapshot(s=>{rows=s.docs.map(d=>({...d.data(),id:d.id,time:d.data().completed.toMillis()})).sort((a,b)=>b.time-a.time);draw()},()=>{clearInterval(tick);host.textContent='Collections unavailable'});
  return ()=>{off();clearInterval(tick)};
};
