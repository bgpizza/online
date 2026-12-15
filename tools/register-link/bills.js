function posBillData(bill){
 return {state:cancelledBill(bill)?'voided':'billed',billNumber:String(bill.number),totalPaise:orderTotal(bill),discountPaise:bill.discount||0,loyaltyPaise:loyaltyDiscount(bill),points:redeemedPoints(bill)};
}
async function syncWebsiteReceipts(){
 const session=webSession;
 if(!session||webReceiptBusy||isOffline())return;
 const drafts=[state.order,...state.held],bills=new Map(state.bills.filter(b=>b.webOrderId).map(b=>[b.webOrderId,b]));
 const root=typeof webDocumentRoot==='function'?webDocumentRoot():webDocumentRoot;
 let synced=0,errors=[];
 webReceiptBusy=true;
 try{
  for(const order of webOrders){
   if(session!==webSession||isOffline())break;
   if(!order.updateTime||!['ACCEPTED','PREPARING','READY','OUT FOR DELIVERY'].includes(order.status))continue;
   const orderId=order.orderId,id=order.posDocId||orderId,bill=bills.get(orderId),prior=order.posReceipt;
   if(!/^[-\w]+$/.test(id))continue;
   try{
    if(bill){
      const data=posBillData(bill);
      if(prior&&Object.keys(data).every(k=>data[k]===prior[k]))continue;
      if(prior?.billNumber&&prior.billNumber!==data.billNumber)throw Error('Different POS bill already linked');
      const result=await webPost(':syncPosBill',{...data,id,orderId,updateTime:order.updateTime});
      if(!result?.ok)throw Error('Awaiting confirmation');
      order.posReceipt=data;synced++;
    }else if(!prior&&drafts.some(d=>d.webOrderId===orderId)){
      const fields={state:webStr('loaded')};
      await webCommit(session,[{update:{name:root+'orders/'+id,fields:{posReceipt:{mapValue:{fields}}}},updateMask:{fieldPaths:['posReceipt']},currentDocument:{updateTime:order.updateTime}}]);
      synced++;
    }
   }catch(e){errors.push(orderId+': '+e.message)}
  }
  if(session===webSession)webReceiptMessage=errors.length?'Bill sync pending · '+errors.join(' · '):synced?'POS receipt sync confirmed · '+dateText(stamp()):'Active website bills checked · '+dateText(stamp());
 }finally{webReceiptBusy=false;if(posSession&&page==='website')render()}
}
// BG Bill Sync v2
function posCanLink(o){
 return isOwner()&&webSession&&!isOffline()&&o.updateTime&&['ACCEPTED','PREPARING','READY','OUT FOR DELIVERY'].includes(o.status)&&!o.deliveryCollection&&!o.paid&&!o.isPaid&&!['paid','success','captured'].includes(String(o.paymentStatus).toLowerCase())&&o.posReceipt?.state!=='voided'&&![state.order,...state.held,...state.bills].some(b=>b.webOrderId===o.orderId);
}
function posSyncLabel(o,b){
 const r=o.posReceipt;
 if(r?.state==='voided')return 'POS void';
 if(r?.state==='billed'&&Number.isSafeInteger(r.totalPaise))return 'POS '+money(r.totalPaise)+(b&&Object.entries(posBillData(b)).some(([k,v])=>r[k]!==v)?' · Update pending':' · Confirmed');
 return 'Website '+money(Math.round(Number(o.total)*100))+(b||r?.billNumber?' · POS pending':'');
}
async function webLinkBill(id){
 const o=webOrders.find(x=>x.orderId===id),session=webSession,actor=posSession;
 if(!o||!posCanLink(o)||webReceiptBusy)return notify('Refresh and check the active order and register.');
 const num=prompt('Enter the exact New Sale bill number for '+id+' · '+o.name,o.posReceipt?.billNumber||'')?.trim();
 if(!num)return;
 const matches=state.bills.filter(b=>String(b.number)===num),b=matches[0];
 if(matches.length!==1||b.webOrderId||cancelledBill(b)||b.importedInvoice||webOrders.some(x=>x.orderId!==id&&x.posReceipt?.billNumber===num)||(o.posReceipt?.billNumber&&o.posReceipt.billNumber!==num))return notify('Bill missing, cancelled, imported or already linked. Check Bill history.');
 const data=posBillData(b);
 if(!confirm('Link order '+id+' · '+o.name+' · '+money(Math.round(o.total*100))+' to bill '+num+' · '+dateText(b.created)+' · '+(b.customer?.name||'Walk-in')+'?\nMaster and Rider will use '+money(data.totalPaise)+' after discounts. Check both records. This cannot be reassigned here.'))return;
 webReceiptBusy=true;
 try{
  const result=await webPost(':syncPosBill',{...data,manualLink:true,id:o.posDocId||id,orderId:id,updateTime:o.updateTime});
  if(!result?.ok)throw Error('Confirmation missing');
  o.posReceipt=data;
  if(session!==webSession||actor!==posSession||!isOwner())return;
  const ok=update(d=>{
   const current=d.bills.find(x=>x.number===b.number);
   if(!current||current.webOrderId||JSON.stringify(posBillData(current))!==JSON.stringify(data)||[d.order,...d.held,...d.bills].some(x=>x.webOrderId===id))throw Error('Register changed');
   current.webOrderId=id;
  });
  notify(ok?'POS bill linked · '+money(data.totalPaise):'Server linked. Refresh and retry the same bill to save locally.');
 }catch(e){if(session===webSession)notify('Refresh before retrying the same bill. '+e.message)}
 finally{webReceiptBusy=false;if(session===webSession)void webRefresh()}
}
