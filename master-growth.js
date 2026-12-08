(function(){
'use strict';
function init(){
 const host=document.getElementById('viewPromotions');
 if(!host||!window.firebase?.functions)return;
 const api=firebase.app().functions('us-central1').httpsCallable('growthAdminV1');
 const panel=document.createElement('details');panel.style.cssText='padding:16px;margin:12px 0;border:1px solid #ddd;border-radius:12px;';
 panel.innerHTML='<summary style="cursor:pointer;font-weight:700">Growth & Marketing — pilot</summary><p>Referral and comeback campaigns. Existing coupons remain valid until expiry when a campaign is paused.</p><form></form><p role="status"></p>';
 host.insertBefore(panel,host.children[1]||null);
 const form=panel.querySelector('form'),status=panel.querySelector('[role=status]');
 const fields={referralEnabled:['Enable referrals','checkbox'],comebackEnabled:['Enable comeback rewards','checkbox'],referralAmount:['Referral reward (₹)',1,100],referralMinimum:['Referral minimum (₹)',299,10000],comebackAmount:['Comeback reward (₹)',1,100],comebackMinimum:['Comeback minimum (₹)',299,10000],comebackDays:['Days since last completed order',15,180],validDays:['Reward validity (days)',1,30],pilotLimit:['Lifetime pilot claim limit per campaign',1,500]};
 const inputs={};let loaded=false;
 for(const [k,[label,type,max]] of Object.entries(fields)){const l=document.createElement('label');l.style.cssText='display:flex;align-items:center;gap:12px;justify-content:space-between;margin:8px 0;';l.textContent=label;const i=document.createElement('input');i.type=type==='checkbox'?'checkbox':'number';if(type!=='checkbox'){i.min=type;i.max=max;i.step=1;i.required=true;}i.disabled=true;l.append(i);form.append(l);inputs[k]=i;}
 const save=document.createElement('button');save.type='submit';save.className='primary';save.textContent='Save campaigns';save.disabled=true;form.append(save);
 function render(data){for(const [k,i] of Object.entries(inputs)){i.disabled=false;if(i.type==='checkbox')i.checked=data.settings[k];else i.value=data.settings[k];}save.disabled=false;loaded=true;const m=data.metrics||{};status.textContent='Invited customers: '+(m.referralClaims||0)+' · Completed referrals: '+(m.referralCompleted||0)+' · Comeback claims: '+(m.comebackClaims||0);}
 panel.addEventListener('toggle',async()=>{if(!panel.open||loaded)return;try{render((await api({action:'get'})).data);}catch(e){status.textContent=e.message||'Could not load campaigns.';}});
 form.addEventListener('submit',async e=>{e.preventDefault();if(!loaded)return;save.disabled=true;const settings=Object.fromEntries(Object.entries(inputs).map(([k,i])=>[k,i.type==='checkbox'?i.checked:Number(i.value)]));try{render((await api({action:'save',settings})).data);status.textContent='Saved. '+status.textContent;}catch(e){status.textContent=e.message||'Could not save.';}finally{save.disabled=false;}});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
