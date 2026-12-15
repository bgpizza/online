const {stop}=require('./rider-stop');
const {onDocumentWritten}=require('firebase-functions/v2/firestore');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const {getMessaging}=require('firebase-admin/messaging');
const {randomUUID}=require('node:crypto');

async function alertRider(db,phone,type){
  const account=db.doc('riderAccounts/'+phone);
  const device=db.doc('riderDevices/'+phone);
  const token=(await device.get()).data()?.token;
  if(!(await account.get()).data()?.active)return;
  let result='No push registration';
  if(token){
    try{
      await getMessaging().send({token,data:{type},webpush:{headers:{Urgency:'high',TTL:'120'}}});
      result='Sent to push service';
    }catch(err){result=err.code||'Push failed';}
  }
  await account.update({lastAlert:result,alertAt:FieldValue.serverTimestamp()}).catch(()=>{});
}

exports.riderOrderFeedV1=onDocumentWritten('orders/{orderId}',async event=>{
  const id=event.params.orderId,db=getFirestore();
  const before=event.data.before.data(),after=event.data.after.data();
  if(before&&after&&before.status===after.status&&before.orderType===after.orderType)return;
  const queue=db.doc('riderUpcoming/'+id);
  const notify=await db.runTransaction(async t=>{
    const read=async path=>(await t.get(db.doc(path))).data();
    const order=await read('orders/'+id);
    const prior=(await t.get(queue)).data();
    const status=order?.status;
    if(!order||order.orderType==='takeaway'||!['READY','OUT FOR DELIVERY'].includes(status)){
      if(prior)t.delete(queue);
      return;
    }
    if(status==='READY'&&prior?.status==='READY'&&prior.assignment)return;
    if(status==='READY'){
      t.set(queue,{...readyCard(order,'OPEN'),name:''});
      return 'OPEN';
    }
    const phone=(await read('dispatchConfig/defaultRider'))?.phone;
    const rider=phone?await read('riderAccounts/'+phone):null;
    if(!rider?.active||rider.onDuty===false){
      if(prior)t.delete(queue);
      return;
    }
    if(status==='OUT FOR DELIVERY'){
      const job=await read('riderJobs/'+id);
      if(prior)t.delete(queue);
      if(job||after?.status!=='OUT FOR DELIVERY'||before?.status==='OUT FOR DELIVERY')return;
      // Support dispatches made outside the Master web page.
      const session=randomUUID();
      t.set(db.doc('riderJobs/'+id),{phone,session,started:FieldValue.serverTimestamp()});
      t.set(db.doc('riderLocations/'+id),{session});
      t.set(db.doc('riderStops/'+id),stop(order));
      return;
    }

  });
  if(notify==='OPEN'){
    const accounts=await db.collection('riderAccounts').where('active','==',true).get();
    await Promise.allSettled(accounts.docs.filter(d=>d.data().onDuty!==false).map(d=>alertRider(db,d.id,'RIDER_READY')));
  }
});

exports.riderAssignedAlertV1=onDocumentWritten('riderJobs/{orderId}',async event=>{
  const job=event.data.after.data();
  if(!job||job.pickup||job.session===event.data.before.data()?.session)return;
  const db=getFirestore();
  if((await event.data.after.ref.get()).data()?.session===job.session)await alertRider(db,job.phone,'RIDER_DISPATCH');
});

const {onCall,HttpsError}=require('firebase-functions/v2/https');
exports.riderRefreshStopV1=onCall(async req=>{
  const id=req.data?.id,phone=req.auth?.token?.phone_number;
  if(!phone||typeof id!=='string'||!id||id.includes('/'))throw new HttpsError('permission-denied','Sign in with rider phone.');
  const db=getFirestore();
  await db.runTransaction(async t=>{
    const read=async path=>(await t.get(db.doc(path))).data();
    const job=await read('riderJobs/'+id);
    if(!job||job.phone!==phone||Date.now()-job.started.toMillis()>=7200000||!(await read('riderAccounts/'+phone))?.active)
      throw new HttpsError('permission-denied','Assignment unavailable.');
    const order=await read('orders/'+id);
    if(order?.status!=='OUT FOR DELIVERY'||order.orderType==='takeaway')throw new HttpsError('failed-precondition','Order closed.');
    t.set(db.doc('riderStops/'+id),stop(order));
  });
  return {ok:true};
});

exports.riderEventV1=onCall(async req=>{
  const {id,session,reason,manual}=req.data||{},phone=req.auth?.token?.phone_number;
  const issue=reason!==undefined;
  if(!phone||typeof id!=='string'||!id||id.includes('/')||!session||
    (issue&&!['No answer','Incorrect address','Customer unavailable','Order refused','Payment problem','Vehicle problem','Traffic delay'].includes(reason)))
    throw new HttpsError('invalid-argument','Check delivery details.');
  const db=getFirestore();
  const orderId=await db.runTransaction(async t=>{
    const read=async path=>(await t.get(db.doc(path))).data();
    const job=await read('riderJobs/'+id);
    if(job?.phone!==phone||job.session!==session||Date.now()-job.started.toMillis()>=7200000||!(await read('riderAccounts/'+phone))?.active)
      throw new HttpsError('permission-denied','Assignment unavailable.');
    const order=await read('orders/'+id);
    if(order?.status!=='OUT FOR DELIVERY'||order.orderType==='takeaway')throw new HttpsError('failed-precondition','Order closed.');
    const ref=db.doc((issue?'riderIssues/':'deliveryArrivals/')+id);
    const old=(await t.get(ref)).data();
    if(old?.session===session){
      if(!issue||(!old.resolved&&old.reason===reason))return null;
      if(Date.now()-old.at.toMillis()<30000)throw new HttpsError('resource-exhausted','Wait 30 seconds to report again.');
    }
    if(!issue&&manual!==true){
      const loc=await read('riderLocations/'+id),pin=stop(order).pin;
      if(!pin||loc?.session!==session||!loc.fix||Math.abs(Date.now()-loc.fix.toMillis())>45000||
        !(111195*Math.hypot(loc.lat-pin.lat,(loc.lng-pin.lon)*Math.cos(pin.lat*Math.PI/180))<=50))
        throw new HttpsError('failed-precondition','Check GPS.');
    }
    t.set(ref,{session,at:FieldValue.serverTimestamp(),...(issue?{phone,reason,resolved:false}:{})});
    return String(order.orderId||id);
  });
  if(orderId)try{
    const snap=await (issue?db.collection('masterPushTokens').where('enabled','==',true):db.collection('pushTokens').where('orderId','==',orderId)).get();
    const tokens=[...new Set(snap.docs.map(d=>d.data().token).filter(Boolean))];
    if(tokens.length)await getMessaging().sendEachForMulticast({tokens,data:issue?
      {type:'RIDER_ISSUE',orderId,title:'Rider needs help',body:'#'+orderId.slice(-6)+' · '+reason}:
      {status:'OUT FOR DELIVERY',orderId,title:'Bake & Grill',body:'Your rider is near the delivery address.'},
      webpush:{headers:{Urgency:'high',TTL:'120'}}});
  }catch(e){console.warn('Delivery alert',e.code);}
  return {ok:true};
});

function readyCard(order,phone){
  const {name,total,discountPaise}=stop(order);
  return {phone,status:'READY',name,total,discountPaise,assignment:randomUUID(),updated:FieldValue.serverTimestamp()};
}
exports.createRiderPickup=master=>onCall(async req=>{
  const {id,assign,assignment}=req.data||{};
  const phone=req.auth?.token?.phone_number;
  const manager=req.auth?.uid===master&&req.auth?.token?.firebase?.sign_in_provider==='password';
  if(typeof id!=='string'||!id||id.includes('/')||(!manager&&!phone))
    throw new HttpsError('permission-denied','Sign in again.');
  const db=getFirestore(),queue=db.doc('riderUpcoming/'+id),ref=db.doc('orders/'+id);
  const result=await db.runTransaction(async t=>{
    const order=(await t.get(ref)).data(),card=(await t.get(queue)).data();
    if(manager&&req.data.action==='verify'){
      const check=db.doc('riderChecks/'+id),pending=(await t.get(check)).data();
      if(!pending||pending.verified||pending.onlinePaise!==req.data.onlinePaise||order?.status!=='DELIVERED'||order.deliveryCollection?.onlinePaise!==pending.onlinePaise)
        throw new HttpsError('failed-precondition','Recheck the order and bank credit.');
      const audit={verified:true,verifiedAt:FieldValue.serverTimestamp(),verifiedBy:req.auth.uid};
      t.update(check,audit);
      t.update(ref,{upiReview:audit});
      t.update(db.doc('riderReceipts/'+id),{upiReview:audit});
      return {ok:true};
    }
    if(manager&&req.data.action==='renew'){
      const refJob=db.doc('riderJobs/'+id),job=(await t.get(refJob)).data();
      if(!job||job.session!==req.data.session||order?.status!=='OUT FOR DELIVERY'||order.orderType==='takeaway'||!(await t.get(db.doc('riderAccounts/'+job.phone))).data()?.active)
        throw new HttpsError('failed-precondition','Assignment changed or inactive.');
      if(Date.now()-job.started.toMillis()<6600000)throw new HttpsError('failed-precondition','Renew during the last 10 minutes or after expiry.');
      t.update(refJob,{started:FieldValue.serverTimestamp(),renewedBy:req.auth.uid,originalStart:job.originalStart||job.started});
      return {notify:job.phone,renewed:true};
    }
    if(order?.status!=='READY'||order.orderType==='takeaway')
      throw new HttpsError('failed-precondition','This order is no longer ready for pickup.');
    if(manager){
      if(typeof assign!=='string'||!/^\+91[6-9]\d{9}$/.test(assign))throw new HttpsError('invalid-argument','Check rider number.');
      const rider=(await t.get(db.doc('riderAccounts/'+assign))).data();
      if(!rider?.active||rider.onDuty===false)throw new HttpsError('failed-precondition','Select an active rider on duty.');
      t.set(queue,readyCard(order,assign));return {notify:assign};
    }
    if(req.data.action==='accept'){
      if(!card||card.phone!=='OPEN'||card.status!=='READY'||!assignment||card.assignment!==assignment)
        throw new HttpsError('failed-precondition','Order already taken or no longer available.');
      const account=(await t.get(db.doc('riderAccounts/'+phone))).data();
      const device=(await t.get(db.doc('riderDevices/'+phone))).data();
      if(!account?.active||account.onDuty===false||!device?.token)
        throw new HttpsError('permission-denied','Go online and enable notifications before accepting.');
      if(order.posReceipt?.state==='voided'||(await t.get(db.doc('riderJobs/'+id))).exists)
        throw new HttpsError('failed-precondition','Pickup unavailable. Check with shop.');
      t.set(queue,{...readyCard(order,phone),ackAt:FieldValue.serverTimestamp()});
      return {ok:true};
    }
    if(card?.phone!==phone||card.status!=='READY'||(card.assignment||'')!==assignment)
      throw new HttpsError('permission-denied','Assignment changed. Refresh orders.');
    const account=(await t.get(db.doc('riderAccounts/'+phone))).data();
    const device=(await t.get(db.doc('riderDevices/'+phone))).data();
    if(!account?.active||!device?.token)throw new HttpsError('permission-denied','Check rider account and notifications.');
    if(req.data.action==='ack'){
      if(!card.ackAt)t.update(queue,{ackAt:FieldValue.serverTimestamp()});
      return {ok:true};
    }
    if(req.data.action)throw new HttpsError('invalid-argument','Invalid pickup action.');
    const session=randomUUID(),now=Date.now(),status='OUT FOR DELIVERY';
    const orderId=String(order.orderId||id);
    const change={status,updatedAt:FieldValue.serverTimestamp(),outForDeliveryAt:now,estimatedDeliveryMin:20,estimatedDeliveryMax:20,expectedDeliveryMinutes:20};
    t.update(ref,{...change,statusHistory:FieldValue.arrayUnion({status,at:now,by:req.auth.uid})});
    t.set(db.doc('publicStatuses/'+orderId),{...change,orderId,customerId:order.customerId||null},{merge:true});
    t.set(db.doc('riderJobs/'+id),{phone,session,started:FieldValue.serverTimestamp(),pickup:true});
    t.set(db.doc('riderLocations/'+id),{session});
    t.set(db.doc('riderStops/'+id),stop(order));
    t.delete(queue);
    return {session};
  });
  if(result.notify){await alertRider(db,result.notify,result.renewed?'RIDER_DISPATCH':'RIDER_READY');return {ok:true}}
  return result;
});
