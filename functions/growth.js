'use strict';
// All reward records are private server-side. The existing checkout verifies the
// generated, phone-bound, single-use coupons; no client can mint rewards.
const {randomBytes,createHash} = require('node:crypto');
const {onCall,HttpsError} = require('firebase-functions/v2/https');
const {onDocumentUpdated} = require('firebase-functions/v2/firestore');
const {getFirestore} = require('firebase-admin/firestore');
const DAY=86400000;
const key=phone=>createHash('sha256').update(phone).digest('hex');
const token=prefix=>prefix+randomBytes(12).toString('hex').toUpperCase();
function phoneOf(request) {
  const t=request.auth?.token;
  if(t?.firebase?.sign_in_provider!=='phone'||!/^\+91\d{10}$/.test(t.phone_number||'')) throw new HttpsError('unauthenticated','Verify your mobile number first.');
  return t.phone_number.slice(3);
}
const defaults={referralEnabled:false,comebackEnabled:false,referralAmount:30,referralMinimum:399,comebackAmount:20,comebackMinimum:299,comebackDays:30,validDays:14,pilotLimit:50};
const configRef=db=>db.collection('growthPrivate').doc('config');
function config(snap){return {...defaults,...snap.data()};}
function coupon(phone,value,minimum,expiresAt,firstOrderOnly=false){
  return {type:'fixed',value,minimum,expiresAt,active:true,firstOrderOnly,oncePerCustomer:true,recipientPhone:phone,orderScope:'both'};
}
function dateMs(v){return typeof v?.toMillis==='function'?v.toMillis():0;}
function completed(s){return s.docs.map(d=>d.data()).filter(o=>o.status==='DELIVERED');}
function ordersFor(db,phone){return db.collection('orders').where('phone','==',phone);}
function isMaster(req,uid){return req.auth?.uid===uid&&req.auth?.token?.firebase?.sign_in_provider==='password';}
function validateConfig(data) {
  const out={};
  for(const k of ['referralEnabled','comebackEnabled']){if(typeof data[k]!=='boolean')throw new HttpsError('invalid-argument','Invalid campaign flag');out[k]=data[k];}
  const limits={referralAmount:[1,100],referralMinimum:[299,10000],comebackAmount:[1,100],comebackMinimum:[299,10000],comebackDays:[15,180],validDays:[1,30],pilotLimit:[1,500]};
  for(const [k,[lo,hi]] of Object.entries(limits)){if(!Number.isSafeInteger(data[k])||data[k]<lo||data[k]>hi)throw new HttpsError('invalid-argument','Invalid '+k);out[k]=data[k];}
  return out;
}
function createGrowthFunctions(masterUid){
  const admin=onCall({region:'us-central1'},async req=>{
    if(!isMaster(req,masterUid))throw new HttpsError('permission-denied','Master only.');
    const db=getFirestore();
    if(req.data?.action==='save')await configRef(db).set(validateConfig(req.data.settings||{}),{merge:true});
    else if(req.data?.action!=='get')throw new HttpsError('invalid-argument','Invalid action.');
    const [s,m]=await Promise.all([configRef(db).get(),db.collection('growthPrivate').doc('metrics').get()]);
    return {settings:config(s),metrics:m.data()||{}};
  });
  const customer=onCall({region:'us-central1',maxInstances:5},async req=>{
    const phone=phoneOf(req),db=getFirestore(),id=key(phone);
    const member=db.collection('growthMembers').doc(id), claim=db.collection('growthClaims').doc(id);
    const metrics=db.collection('growthPrivate').doc('metrics'), now=Date.now();
    const action=req.data?.action;
    if(!['get','invite','redeem','comeback'].includes(action))throw new HttpsError('invalid-argument','Invalid action.');
    const invite=String(req.data?.code||'').trim().toUpperCase();
    if(action==='redeem'&&!/^BG[0-9A-F]{24}$/.test(invite))throw new HttpsError('invalid-argument','Invalid invite code.');
    return db.runTransaction(async tx=>{
      const [settings,m,c,counts]=await Promise.all([tx.get(configRef(db)),tx.get(member),tx.get(claim),tx.get(metrics)]);
      const cfg=config(settings), prior=m.data()||{}, previous=c.data()||{}, stats=counts.data()||{};
      if(action==='get')return {referralEnabled:cfg.referralEnabled,comebackEnabled:cfg.comebackEnabled,referralAmount:cfg.referralAmount,referralMinimum:cfg.referralMinimum,code:prior.code||null,inviteCoupon:previous.couponCode||null,comebackCoupon:prior.comebackCoupon||null,rewards:prior.rewards||[]};
      if(action==='invite'){
        if(!cfg.referralEnabled)throw new HttpsError('failed-precondition','Referral campaign is paused.');
        if(prior.code)return {code:prior.code};
        const history=await tx.get(ordersFor(db,phone));
        if(!completed(history).length)throw new HttpsError('failed-precondition','Complete an order before inviting friends.');
        const code=token('BG'),ref=db.collection('growthInviteCodes').doc(code);
        tx.create(ref,{owner:id});tx.set(member,{phone,code},{merge:true});return {code};
      }
      if(action==='redeem'){
        if(!cfg.referralEnabled)throw new HttpsError('failed-precondition','Referral campaign is paused.');
        if(c.exists){if(previous.invite===invite)return {couponCode:previous.couponCode};throw new HttpsError('already-exists','An invite is already linked.');}
        const [inv,history]=await Promise.all([tx.get(db.collection('growthInviteCodes').doc(invite)),tx.get(ordersFor(db,phone))]);
        if(!inv.exists||inv.data().owner===id)throw new HttpsError('failed-precondition','Invalid or own referral.');
        if(history.docs.some(d=>d.data().status!=='CANCELLED'))throw new HttpsError('failed-precondition','Only new customers qualify.');
        if((stats.referralClaims||0)>=cfg.pilotLimit)throw new HttpsError('resource-exhausted','Referral pilot limit reached.');
        const couponCode=token('RF'),expiresAt=now+cfg.validDays*DAY;
        tx.create(db.collection('coupons').doc(couponCode),coupon(phone,cfg.referralAmount,cfg.referralMinimum,expiresAt,true));
        tx.create(claim,{phone,owner:inv.data().owner,invite,couponCode,expiresAt,amount:cfg.referralAmount,minimum:cfg.referralMinimum,validDays:cfg.validDays,paid:false});
        tx.set(metrics,{referralClaims:(stats.referralClaims||0)+1},{merge:true});return {couponCode,expiresAt};
      }
      if(!cfg.comebackEnabled)throw new HttpsError('failed-precondition','Comeback campaign is paused.');
      const history=await tx.get(ordersFor(db,phone));
      if(history.docs.some(d=>!['DELIVERED','CANCELLED'].includes(d.data().status)))throw new HttpsError('failed-precondition','You have an active order.');
      const last=Math.max(0,...completed(history).map(o=>Math.max(dateMs(o.updatedAt),dateMs(o.createdAt))));
      if(!last||now-last<cfg.comebackDays*DAY)throw new HttpsError('failed-precondition','No comeback reward available yet.');
      if(prior.comebackLast===last){if(prior.comebackExpiresAt>now)return {couponCode:prior.comebackCoupon};throw new HttpsError('failed-precondition','Reward for this period has expired.');}
      if((stats.comebackClaims||0)>=cfg.pilotLimit)throw new HttpsError('resource-exhausted','Comeback pilot limit reached.');
      const couponCode=token('CB'),expiresAt=now+cfg.validDays*DAY;
      tx.create(db.collection('coupons').doc(couponCode),coupon(phone,cfg.comebackAmount,cfg.comebackMinimum,expiresAt));
      tx.set(member,{phone,comebackLast:last,comebackCoupon:couponCode,comebackExpiresAt:expiresAt},{merge:true});
      tx.set(metrics,{comebackClaims:(stats.comebackClaims||0)+1},{merge:true});return {couponCode,expiresAt};
    });
  });
  const complete=onDocumentUpdated({document:'orders/{orderId}',retry:true},async event=>{
    const before=event.data?.before?.data(), after=event.data?.after?.data();
    if(!before||!after||before.status==='DELIVERED'||after.status!=='DELIVERED'||!/^\d{10}$/.test(after.phone||''))return;
    if(!/^RF[0-9A-F]{24}$/.test(after.couponCode||''))return;
    const db=getFirestore(),claim=db.collection('growthClaims').doc(key(after.phone)),metrics=db.collection('growthPrivate').doc('metrics');
    await db.runTransaction(async tx=>{
      const [c,order,m]=await Promise.all([tx.get(claim),tx.get(event.data.after.ref),tx.get(metrics)]);
      const v=c.data(),o=order.data();
      if(!v||v.paid||!o||o.status!=='DELIVERED'||o.couponCode!==v.couponCode||o.subtotal<v.minimum||o.couponDiscount!==v.amount)return;
      const owner=db.collection('growthMembers').doc(v.owner), recipient=await tx.get(owner), r=recipient.data();
      if(!r||!/^\d{10}$/.test(r.phone||''))return;
      const code=token('RW'),expiresAt=Date.now()+v.validDays*DAY;
      tx.create(db.collection('coupons').doc(code),coupon(r.phone,v.amount,v.minimum,expiresAt));
      tx.update(owner,{rewards:[...(r.rewards||[]),{code,expiresAt,amount:v.amount}]});
      tx.update(claim,{paid:true,orderId:event.params.orderId,rewardCode:code});
      tx.set(metrics,{referralCompleted:(m.data()?.referralCompleted||0)+1},{merge:true});
    });
  });
  return {growthAdminV1:admin,growthCustomerV1:customer,growthReferralCompleteV1:complete};
}
module.exports={createGrowthFunctions,validateConfig,coupon,defaults};
