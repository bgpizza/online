'use strict';
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {getFirestore}=require('firebase-admin/firestore');
const {stop}=require('./rider-stop');
const key=s=>typeof s==='string'&&/^[-\w]{1,128}$/.test(s);
const cents=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
function receipt(d){
  if(!key(d?.id)||!key(d.orderId)||!key(d.billNumber)||d.billNumber.length>40||
    !['billed','voided'].includes(d.state)||!Number.isFinite(Date.parse(d.updateTime))||
    ![d.totalPaise,d.discountPaise,d.loyaltyPaise,d.points].every(cents)||
    d.loyaltyPaise>d.discountPaise||Boolean(d.points)!==Boolean(d.loyaltyPaise))
    throw new HttpsError('invalid-argument','Check POS receipt amounts.');
  const {billNumber,state,totalPaise,discountPaise,loyaltyPaise,points}=d;
  return {billNumber,state,totalPaise,discountPaise,loyaltyPaise,points};
}
exports.create=master=>onCall({enforceAppCheck:true},async req=>{
  if(req.auth?.uid!==master||req.auth?.token?.firebase?.sign_in_provider!=='password')
    throw new HttpsError('permission-denied','Master required.');
  const d=req.data,r=receipt(d),db=getFirestore(),ref=db.doc('orders/'+d.id);
  return db.runTransaction(async t=>{
    const snap=await t.get(ref),o=snap.data(),old=o?.posReceipt;
    if(!o||(o.orderId||d.id)!==d.orderId||!['ACCEPTED','PREPARING','READY','OUT FOR DELIVERY'].includes(o.status)||
      o.deliveryCollection||o.paid===true||o.isPaid===true||['paid','success','captured'].includes(String(o.paymentStatus).toLowerCase())||
      (old?.billNumber&&old.billNumber!==r.billNumber)||(old?.state==='voided'&&r.state!=='voided'))
      throw new HttpsError('failed-precondition','Order closed, paid or linked to another bill.');
    if(Object.keys(r).every(k=>old?.[k]===r[k]))return {ok:true};
    const fraction=(String(d.updateTime).match(/\.(\d+)Z$/)||[])[1]||'';
    if(snap.updateTime.seconds!==Math.floor(Date.parse(d.updateTime)/1000)||snap.updateTime.nanoseconds!==Number(fraction.padEnd(9,'0')))
      throw new HttpsError('aborted','Order changed. Refresh and retry.');
    if(d.manualLink===true){
      const matches=await t.get(db.collection('orders').where('posReceipt.billNumber','==',r.billNumber).limit(2));
      if(matches.docs.some(x=>x.id!==d.id))throw new HttpsError('already-exists','Bill linked to a different order.');
    }
    const target=o.orderType==='takeaway'?null:o.status==='READY'?'riderUpcoming':o.status==='OUT FOR DELIVERY'?'riderStops':null;
    const card=target?db.doc(target+'/'+d.id):null;
    const exists=card&&(await t.get(card)).exists;
    const next=stop({...o,posReceipt:r});
    t.update(ref,{posReceipt:r});
    if(exists)t.update(card,{total:next.total,discountPaise:next.discountPaise});
    return {ok:true};
  });
});
