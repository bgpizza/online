const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');

exports.finishDelivery=master=>onCall(async req=>{
  const {id,session,method,amount,upi}=req.data||{};
  const isMaster=req.auth?.uid===master && req.auth?.token?.firebase?.sign_in_provider==='password';
  if(!req.auth||typeof id!=='string'||!id||id.includes('/')||!['cash','online'].includes(method))
    throw new HttpsError('invalid-argument','Invalid delivery.');
  const db=getFirestore();
  return db.runTransaction(async t=>{
    const read=async path=>(await t.get(db.doc(path))).data();
    const job=await read('riderJobs/'+id);
    const order=await read('orders/'+id);
    if(!job||!order||order.status!=='OUT FOR DELIVERY'||order.orderType==='takeaway'||job.session!==session)
      throw new HttpsError('failed-precondition','Delivery closed or reassigned. Refresh.');
    if(!isMaster){
      if(req.auth.token.phone_number!==job.phone||Date.now()-job.started.toMillis()>=7200000)
        throw new HttpsError('permission-denied','Assignment expired.');
      const profile=await read('riderAccounts/'+job.phone);
      const loc=await read('riderLocations/'+id);
      const device=await read('riderDevices/'+job.phone);
      if(!profile?.active||!device?.token||!loc?.fix||loc.session!==session||Date.now()-loc.fix.toMillis()>60000)
        throw new HttpsError('permission-denied','Check account, alerts and fresh GPS.');
    }
    const total=Number(order.total);
    if(!Number.isFinite(total)||total<0||total!==amount||order.paid===true||order.isPaid===true||['paid','success','captured'].includes(String(order.paymentStatus).toLowerCase()))
      throw new HttpsError('failed-precondition','Check amount or existing payment with shop.');
    if(method==='online'&&!isMaster){
      const pay=await read('dispatchConfig/payment');
      if((pay?.upi||'8240266267@okbizaxis')!==upi)throw new HttpsError('failed-precondition','UPI settings changed. Contact shop.');
    }
    const now=FieldValue.serverTimestamp();
    t.create(db.doc('riderReceipts/'+id),{phone:job.phone,method,amount:total,completed:now,recordedBy:isMaster?'master':'rider',...(method==='online'&&upi&&!isMaster?{upi}:{})});
    t.update(db.doc('orders/'+id),{status:'DELIVERED',updatedAt:now,deliveredAt:Date.now(),paymentMethod:method==='online'?'UPI':'Cash',statusHistory:FieldValue.arrayUnion({status:'DELIVERED',at:Date.now(),by:req.auth.uid})});
    t.set(db.doc('publicStatuses/'+(order.orderId||id)),{status:'DELIVERED',customerId:order.customerId||null,orderId:order.orderId||id,updatedAt:now},{merge:true});
    for(const name of ['riderJobs','riderLocations','riderStops'])t.delete(db.doc(name+'/'+id));
    return {ok:true};
  });
});
