const {onCall,onRequest,HttpsError}=require('firebase-functions/v2/https');
const {getFirestore,Timestamp,FieldValue}=require('firebase-admin/firestore');
const {createHash,randomBytes}=require('node:crypto');
const digest=value=>createHash('sha256').update(value).digest('hex');
const duration=7200000;
exports.riderNativeGrantV1=onCall(async req=>{
  const phone=req.auth?.token?.phone_number,{id,session,stop}=req.data||{};
  if(!phone||typeof id!=='string'||!id||id.includes('/')||typeof session!=='string'||!session)
    throw new HttpsError('permission-denied','Rider sign in required.');
  const db=getFirestore(),link=db.doc('riderNativeLinks/'+phone);
  return db.runTransaction(async t=>{
    if(stop===true){
      const prev=(await t.get(link)).data();
      if(prev?.id===id&&prev.session===session)t.delete(link);
      return {stopped:true};
    }
    const get=async p=>(await t.get(db.doc(p))).data();
    const job=await get('riderJobs/'+id);
    if(job?.phone!==phone||job.session!==session||Date.now()-job.started.toMillis()>=duration||
      !(await get('riderAccounts/'+phone))?.active||(await get('orders/'+id))?.status!=='OUT FOR DELIVERY')
      throw new HttpsError('permission-denied','Check assignment and account.');
    const code=randomBytes(32).toString('base64url');
    const issued=Date.now();
    t.set(link,{id,session,hash:digest(code),issued,expires:Math.min(issued+duration,job.started.toMillis()+duration)});
    return {code};
  });
});

exports.riderNativeFixV1=onRequest({maxInstances:3,timeoutSeconds:15},async(req,res)=>{
  res.set('Cache-Control','no-store');
  const token=/^Bearer ([a-zA-Z0-9_-]{43})$/.exec(req.get('authorization')||'')?.[1];
  const {instance,fix,lat,lng}=req.body||{};
  if(req.method!=='POST'||!token||typeof instance!=='string'||!/^[-a-f0-9]{36}$/.test(instance))return res.sendStatus(403);
  const db=getFirestore(),hash=digest(token),client=digest(instance);
  try{
    const links=await db.collection('riderNativeLinks').where('hash','==',hash).limit(1).get();
    if(links.empty)return res.sendStatus(403);
    const ref=links.docs[0].ref,phone=ref.id;
    const status=await db.runTransaction(async t=>{
      const get=async p=>(await t.get(db.doc(p))).data();
      const now=Date.now(),link=(await t.get(ref)).data();
      if(link?.hash!==hash||now>=link.expires||(link.client?link.client!==client:now-link.issued>120000))return 403;
      const id=link.id,job=await get('riderJobs/'+id);
      if(job?.phone!==phone||job.session!==link.session||now-job.started.toMillis()>=duration||
        !(await get('riderAccounts/'+phone))?.active||(await get('orders/'+id))?.status!=='OUT FOR DELIVERY'){
        t.delete(ref);return 403;
      }
      if(!link.client){t.update(ref,{client});return 200}
      if(fix===undefined)return 200;
      if(!Number.isSafeInteger(fix)||Math.abs(now-fix)>45000||!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lng)||Math.abs(lng)>180)return 422;
      const loc=await get('riderLocations/'+id);
      if(loc?.session!==job.session)return 403;
      if((loc.fix?.toMillis()||0)>=fix)return 200;
      t.set(db.doc('riderLocations/'+id),{session:job.session,at:FieldValue.serverTimestamp(),fix:Timestamp.fromMillis(fix),lat,lng});
      return 200;
    });
    return res.sendStatus(status);
  }catch{return res.sendStatus(503)}
});
