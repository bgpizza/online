const assert=require('node:assert/strict'),vm=require('vm'),fs=require('fs');
const rows={'orders/x':{status:'READY',name:'Secret',total:500},'dispatchConfig/defaultRider':{phone:'a'}},push=[];
const riders=['a','b','c'];
for(const phone of riders){rows['riderAccounts/'+phone]={active:true,onDuty:phone!=='c'};rows['riderDevices/'+phone]={token:phone}}
const snap=k=>({data:()=>rows[k],exists:!!rows[k]});
let rev=0,retries=0;
const db={doc:k=>({k,get:async()=>snap(k),update:async()=>{}}),collection:()=>({where:()=>({get:async()=>({docs:riders.map(id=>({...snap('riderAccounts/'+id),id}))})})}),async runTransaction(f){
 for(;;){const v=rev,w=[];const result=await f({get:async r=>snap(r.k),set:(r,d)=>w.push(()=>rows[r.k]=d),update:(r,d)=>w.push(()=>Object.assign(rows[r.k],d)),delete:r=>w.push(()=>delete rows[r.k])});
 if(v!==rev){retries++;continue}w.forEach(x=>x());rev++;return result}
}};
const ctx={exports:{},require:k=>k.startsWith('firebase')?{onDocumentWritten:(p,f)=>f,onCall:f=>f,getFirestore:()=>db,getMessaging:()=>({send:async d=>push.push(d.token)}),FieldValue:{serverTimestamp:Date.now,arrayUnion:v=>[v]},HttpsError:Error}:require(k.startsWith('.')?'../functions/rider-stop':k)};
vm.runInNewContext(fs.readFileSync('functions/rider-events.js','utf8'),ctx);
(async()=>{
 const trigger=()=>ctx.exports.riderOrderFeedV1({params:{orderId:'x'},data:{before:{data:()=>({status:'PREPARING'})},after:snap('orders/x')}});
 await trigger();await trigger();const card=()=>rows['riderUpcoming/x'];assert.equal(card().name,'');assert.equal(card().phone,'OPEN');assert.deepEqual(push.sort(),['a','b']);
 const fn=ctx.exports.createRiderPickup('master'),old=card().assignment,call=(phone,action='accept',assignment=old)=>fn({data:{id:'x',action,assignment},auth:{uid:phone,token:{phone_number:phone}}});
 await assert.rejects(call('c'));await assert.rejects(call('a',''));
 const res=await Promise.allSettled([call('a'),call('b')]);assert.equal(res.filter(x=>x.status==='fulfilled').length,1);assert(retries);const winner=card().phone;
 assert.equal(card().name,'Secret');assert.equal(rows['orders/x'].status,'READY');await assert.rejects(call(winner==='a'?'b':'a','',card().assignment));
 await call(winner,'',card().assignment);assert(!card());assert.equal(rows['riderJobs/x'].phone,winner);assert.equal(rows['orders/x'].status,'OUT FOR DELIVERY');
 console.log('PASS offer, push, privacy, concurrent retry, off-duty, exclusive pickup and dispatch')
})()
