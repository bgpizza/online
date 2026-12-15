const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');

exports.finishDelivery=master=>onCall(async req=>{
  const {id,session,method,amount,upi}=req.data||{};
  const isMaster=req.auth?.uid===master && req.auth?.token?.firebase?.sign_in_provider==='password';
  if(!req.auth||typeof id!=='string'||!id||id.includes('/')||!['cash','online','split'].includes(method))
    throw new HttpsError('invalid-argument','Invalid delivery.');
  const db=getFirestore();
  return db.runTransaction(async t=>{
    const read=async path=>(await t.get(db.doc(path))).data();
    const job=await read('riderJobs/'+id);
    const order=await read('orders/'+id);
    const attempt=req.data.attempt;
    if(attempt!==undefined&&(typeof attempt!=='string'||!/^[a-f0-9-]{36}$/i.test(attempt)))throw new HttpsError('invalid-argument','Invalid attempt.');
    if(attempt&&order?.status==='DELIVERED'){
      const prior=await read('riderReceipts/'+id);
      if(prior?.attempt===attempt&&prior.phone===req.auth.token.phone_number&&prior.amount===amount&&prior.method===method&&prior.cashPaise===req.data.cashPaise&&prior.onlinePaise===req.data.onlinePaise)return {ok:true,replayed:true};
    }
    if(!job||!order||order.status!=='OUT FOR DELIVERY'||order.orderType==='takeaway'||job.session!==session)
      throw new HttpsError('failed-precondition','Delivery closed or reassigned. Refresh.');
    if(!isMaster){
      if(req.auth.token.phone_number!==job.phone||Date.now()-job.started.toMillis()>=7200000)
        throw new HttpsError('permission-denied','Assignment expired.');
      const profile=await read('riderAccounts/'+job.phone);
      const loc=await read('riderLocations/'+id);
      const device=await read('riderDevices/'+job.phone);
      if(!profile?.active||!device?.token||!loc?.fix||loc.session!==session||Math.abs(Date.now()-loc.fix.toMillis())>60000)
        throw new HttpsError('permission-denied','Check account, alerts and fresh GPS.');
    }
    const total=require('./rider-stop').payable(order);
    if(order.posReceipt?.state==='voided')throw new HttpsError('failed-precondition','POS bill voided. Contact shop.');
    if(!Number.isFinite(total)||total<0||total!==amount||order.paid===true||order.isPaid===true||['paid','success','captured'].includes(String(order.paymentStatus).toLowerCase()))
      throw new HttpsError('failed-precondition','Check amount or existing payment with shop.');
    const cents=Math.round(total*100);
    const cashPaise=method==='cash'?cents:method==='online'?0:req.data.cashPaise;
    const onlinePaise=cents-cashPaise;
    if(!Number.isSafeInteger(cents)||!Number.isSafeInteger(cashPaise)||
      (method==='split'&&(cashPaise<=0||onlinePaise<=0||req.data.onlinePaise!==onlinePaise)))
      throw new HttpsError('invalid-argument','Cash and online amounts must match the order total.');
    if(onlinePaise>0&&!isMaster){
      const pay=await read('dispatchConfig/payment');
      if((pay?.upi||'8240266267@okbizaxis')!==upi)throw new HttpsError('failed-precondition','UPI settings changed. Contact shop.');
    }
    const rate=(await read('riderAccounts/'+job.phone))?.commissionPaise;
    const commissionPaise=Number.isSafeInteger(rate)&&rate>0?rate:0;
    const now=FieldValue.serverTimestamp();
    if(onlinePaise>0)t.create(db.doc('riderChecks/'+id),{phone:job.phone,orderId:order.orderId||id,onlinePaise,at:now,verified:false});
    t.create(db.doc('riderReceipts/'+id),{...(attempt?{attempt}:{}),phone:job.phone,method,amount:total,commissionPaise,cashPaise,onlinePaise,completed:now,recordedBy:isMaster?'master':'rider',...(onlinePaise>0&&upi&&!isMaster?{upi}:{})});
    t.update(db.doc('orders/'+id),{status:'DELIVERED',updatedAt:now,deliveredAt:Date.now(),deliveryCollection:{cashPaise,onlinePaise},paymentMethod:method==='split'?'Cash + UPI':method==='online'?'UPI':'Cash',statusHistory:FieldValue.arrayUnion({status:'DELIVERED',at:Date.now(),by:req.auth.uid})});
    t.set(db.doc('publicStatuses/'+(order.orderId||id)),{status:'DELIVERED',customerId:order.customerId||null,orderId:order.orderId||id,updatedAt:now},{merge:true});
    for(const name of ['riderJobs','riderLocations','riderStops'])t.delete(db.doc(name+'/'+id));
    return {ok:true};
  });
});

exports.settle=master=>onCall(async req=>{
  if(req.auth?.uid!==master||req.auth?.token?.firebase?.sign_in_provider!=='password')throw new HttpsError('permission-denied','Master only.');
  const {phone,paise,key}=req.data||{};
  if(!/^\+91[6-9]\d{9}$/.test(phone)||!Number.isSafeInteger(paise)||paise<=0||!/^[a-f0-9-]{36}$/.test(key))
    throw new HttpsError('invalid-argument','Check the rider and amount.');
  const db=getFirestore(),ref=db.doc('riderSettlements/'+key);
  return db.runTransaction(async t=>{
    if((await t.get(ref)).exists)return {ok:true};
    const lock=db.doc('riderSettlementLocks/'+phone);
    await t.get(lock);
    const rows=async name=>(await t.get(db.collection(name).where('phone','==',phone))).docs.map(d=>d.data());
    const cash=(await rows('riderReceipts')).reduce((n,r)=>n+(r.cashPaise??(r.method==='cash'?Math.round(r.amount*100):0)),0);
    const paid=(await rows('riderSettlements')).reduce((n,r)=>n+r.paise,0);
    if(paise>cash-paid)throw new HttpsError('failed-precondition','Amount exceeds unsettled cash.');
    t.set(lock,{key});
    t.create(ref,{phone,paise,completed:FieldValue.serverTimestamp(),by:master});
    return {ok:true};
  });
});
