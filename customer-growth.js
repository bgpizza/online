/* Customer Growth: private, opt-in coupon wallet. */
(function(){
'use strict';
function init(){
 const host=document.getElementById('accountDashboard');
 if(!host||!window.auth||!window.firebase?.functions)return;
 const section=document.createElement('section');section.className='customer-account-panel';section.hidden=true;
 section.style.cssText='margin:16px 0;padding:16px;border:1px solid #deded7;border-radius:16px;';
 section.innerHTML='<h2>Rewards & invites</h2><p>Invite friends and discover your personal rewards.</p><div data-growth-body></div><p role="status" data-growth-status></p>';
 host.prepend(section);
 const body=section.querySelector('[data-growth-body]'),status=section.querySelector('[data-growth-status]');
 const api=firebase.app().functions('us-central1').httpsCallable('growthCustomerV1');
 const show=(v)=>{status.textContent=v;};
 let epoch=0;
 function button(label,handler){const b=document.createElement('button');b.type='button';b.textContent=label;b.className='btn';b.style.cssText='margin:6px 6px 6px 0;padding:10px;border-radius:8px;cursor:pointer;';b.addEventListener('click',async()=>{const e=epoch;b.disabled=true;try{await handler(e);}catch(err){if(e===epoch)show(err.message||'Please try again.');}finally{b.disabled=false;}});body.append(b);}
 function line(s){const p=document.createElement('p');p.textContent=s;body.append(p);}
 async function copy(s){if(navigator.clipboard)await navigator.clipboard.writeText(s);else throw Error('Copy this code manually: '+s);show('Copied.');}
 function displayCoupon(label,code){line(label+': '+code);button('Copy coupon',()=>copy(code));}
 async function refresh(e=epoch){
  const res=(await api({action:'get'})).data;if(e!==epoch)return;
  body.replaceChildren();section.hidden=!res.referralEnabled&&!res.comebackEnabled&&!res.rewards?.length&&!res.inviteCoupon&&!res.comebackCoupon;
  if(res.referralEnabled){
   line('Invite a new customer: both earn ₹'+res.referralAmount+' on qualifying orders of ₹'+res.referralMinimum+' or more.');
   if(res.code){const url=new URL('/account/',location.origin);url.searchParams.set('invite',res.code);line('Your invite: '+res.code);button('Copy invite link',()=>copy(url.href));button('Share on WhatsApp',()=>{window.open('https://wa.me/?text='+encodeURIComponent('Order from Bake & Grill using my invite: '+url.href),'_blank','noopener,noreferrer');});}
   else button('Create my invite',async e=>{await api({action:'invite'});await refresh(e);});
   if(!res.inviteCoupon){const input=document.createElement('input');input.placeholder='Friend’s invite code';input.maxLength=26;input.autocomplete='off';input.value=new URLSearchParams(location.search).get('invite')||'';input.setAttribute('aria-label','Friend invite code');body.append(input);button('Claim first-order coupon',async e=>{await api({action:'redeem',code:input.value});if(e===epoch){show('Coupon created. Copy it and apply at checkout.');await refresh(e);}});}
  }
  if(res.inviteCoupon)displayCoupon('First-order coupon',res.inviteCoupon);
  if(res.comebackEnabled)button('Check comeback reward',async e=>{await api({action:'comeback'});if(e===epoch){show('Your personal reward is ready.');await refresh(e);}});
  if(res.comebackCoupon)displayCoupon('Comeback coupon',res.comebackCoupon);
  for(const r of res.rewards||[])if(r.expiresAt>Date.now())displayCoupon('Referral reward ₹'+r.amount,r.code);
  if(!section.hidden)line('One coupon per order. Subject to minimum spend, validity and availability.');
 }
 window.auth.onAuthStateChanged(user=>{epoch++;const e=epoch;body.replaceChildren();show('');section.hidden=true;if(user?.phoneNumber)refresh(e).catch(()=>{if(e===epoch)section.hidden=true;});});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
