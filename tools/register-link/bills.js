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
