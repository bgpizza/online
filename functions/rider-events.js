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
    if(!order||order.orderType==='takeaway'||!['NEW','ACCEPTED','PREPARING','READY','OUT FOR DELIVERY'].includes(status)){
      if(prior)t.delete(queue);
      return;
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
    t.set(queue,{phone,status,updated:FieldValue.serverTimestamp()});
    if(prior?.phone!==phone)return phone;
  });
  if(notify)await alertRider(db,notify,'RIDER_UPCOMING');
});

exports.riderAssignedAlertV1=onDocumentWritten('riderJobs/{orderId}',async event=>{
  const job=event.data.after.data();
  if(!job||job.session===event.data.before.data()?.session)return;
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
