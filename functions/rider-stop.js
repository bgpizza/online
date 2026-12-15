(function(){
  function point(lat,lon){
    if(![lat,lon].every(v=>typeof v==='number'||typeof v==='string'&&v.trim()))return null;
    const y=Number(lat),x=Number(lon);
    return Math.abs(y)<=90&&Math.abs(x)<=180&&(x||y)?{lat:y,lon:x}:null;
  }
  function pin(o){
    for(const c of [o.customerLocation,o.deliveryLocation,o.location,o.coordinates,o.location?.coordinates,o.addressDetails,o]){
      if(!c)continue;
      const p=point(c.lat??c.latitude??c._latitude,c.lon??c.lng??c.longitude??c._longitude);
      if(p)return p;
    }
    for(const url of [o.locationUrl,o.googleMapsUrl,o.customerLocation?.googleMapsUrl,o.mapUrl,o.mapLink,o.map]){
      try{
        const u=new URL(url);
        if(!/^(?:www\.|maps\.)?google\.com$/.test(u.hostname))continue;
        const pair=(u.searchParams.get('destination')||u.searchParams.get('q')||u.searchParams.get('query')||'').split(',');
        if(pair.length===2&&point(...pair))return point(...pair);
      }catch{}
    }
    return null;
  }
  function payable(o){
    const r=o.posReceipt;
    return r?.state==='billed'&&Number.isSafeInteger(r.totalPaise)&&r.totalPaise>=0?r.totalPaise/100:Number(o.total);
  }
  function stop(o){
    const c=o.customerLocation||{},a=o.addressDetails||c.addressDetails||{};
    const address=[o.deliveryAddress,o.address,o.fullAddress,c.fullAddress,c.formattedAddress,c.address,a.formattedAddress,a.address].find(s=>typeof s==='string'&&s.trim()&&!/^https?:/i.test(s))||[a.houseNumber||a.house,a.building,a.street||a.road,a.area||a.village,a.pincode].filter(Boolean).join(', ');
    const r=o.posReceipt;
    const discountPaise=r?.state==='billed'&&Number.isSafeInteger(r.totalPaise)&&Number.isSafeInteger(r.discountPaise)?r.discountPaise:0;
    return {discountPaise,version:2,name:String(o.name||o.customerName||''),phone:String(o.phone||''),alternatePhone:String(o.alternatePhone||''),address,landmark:String(a.landmark||o.landmark||''),instructions:String(o.orderInstructions||''),pin:pin(o),total:o.posReceipt?.state==='voided'?null:payable(o)||0};
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={stop,pin,payable};
  else window.BGRiderStop={stop,pin,payable};
})();