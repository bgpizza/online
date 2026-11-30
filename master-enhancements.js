(function(){
 const $=s=>document.querySelector(s),money=n=>"₹"+Math.round(Number(n||0)).toLocaleString("en-IN");
 const items=()=>typeof allMenuAdminItems==="function"?allMenuAdminItems():(window.MENU_ITEMS||[]);
 const escape=s=>typeof esc==="function"?esc(s):String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
 const originalOpen=window.openItemEditor;
 function fillCategories(selected){
  const list=[...new Set(items().map(x=>String(x.category||"").trim()).filter(Boolean))];
  ["Veg Pizza","Chicken Pizza","Burgers","Veg Sandwich","Chicken Sandwich","Quick Bites","Family Combos","Bondhu Combos","Solo Combos","Add-ons"].forEach(x=>{if(!list.includes(x))list.push(x);});
  const select=$("#editCategory");
  if(select)select.innerHTML=list.map(x=>'<option value="'+escape(x)+'" '+(x===selected?"selected":"")+'>'+escape(x)+'</option>').join("");
 }
 const sizes=["Ekla","Bondhu","Family"];
 function selectedCategory(){return $("#editNewCategory").value.trim()||$("#editCategory").value;}
 function showTypeFields(){
  const category=selectedCategory();
  const addon=category==="Add-ons";
  const pizza=!addon&&$("#editItemType").value==="pizza";
  $("#editItemType").disabled=addon;
  $("#editAddonPrices").style.display=addon?"grid":"none";
  $("#editExtraCheeseWrap").style.display=["Burgers","Veg Sandwich","Chicken Sandwich"].includes(category)&&!pizza?"block":"none";
  if($("#editPizzaPrices"))$("#editPizzaPrices").style.display=pizza?"grid":"none";
  if($("#editSinglePriceWrap"))$("#editSinglePriceWrap").style.display=pizza?"none":"block";
 }
 const editorModal=$("#itemEditModal");
 const editorTabs=Array.from(editorModal.querySelectorAll("[data-editor-tab]"));
 let editorSection="details";
 function selectEditorSection(section, field){
  editorSection=section;
  for(const tab of editorTabs)tab.setAttribute("aria-pressed",String(tab.dataset.editorTab===section));
  for(const panel of editorModal.querySelectorAll("[data-editor-panel]"))panel.hidden=panel.dataset.editorPanel!==section;
  editorModal.querySelector(".menu-editor-body").scrollTop=0;
  if(field)$(field).focus();
 }
 for(const tab of editorTabs)tab.addEventListener("click",()=>selectEditorSection(tab.dataset.editorTab));
 function editorError(section, message, field){
  $("#itemEditMsg").textContent=message;
  selectEditorSection(section,field);
 }

 function setEditorFields(item={}){
  editorTabs.find(tab=>tab.dataset.editorTab==="preview").hidden=true;
  selectEditorSection("details");
  const save=$("#saveItemEdit");
  save.disabled=false;
  save.textContent=$("#editId").value?"Save changes":"Publish item";
  $("#restoreItemEdit").hidden=!$("#editId").value;
  $("#itemEditModal").querySelector(".menu-editor-body").scrollTop=0;
  $("#editSortOrder").value=item.sortOrder??"";
  $("#editExtraCheese").value=item.extraCheesePrice??"";
  for(const size of sizes){
   const label=size+" Bite";
   $("#editAddon"+size).value=item.prices?.[label]??item.sizePrices?.[label]??window.MENU_ADDON_DEFAULT_PRICES?.[item.id]?.[label]??"";
  }
  showTypeFields();
 }
 function setEditorStock(id){
  const state=(typeof stock!=="undefined"&&stock[id])||{active:true,qty:""};
  if($("#editItemActive"))$("#editItemActive").checked=state.active!==false;
  if($("#editItemQty"))$("#editItemQty").value=state.qty??"";
 }
 function resetEditorImage(image){
  const preview=$("#editImagePreview");
  if(preview){preview.src=image||"assets/logo.png";preview.dataset.image=image||"";}
  $("#editImageUrl").value=image||"";
  if($("#editImageFile"))$("#editImageFile").value="";
  if($("#removeItemImage"))$("#removeItemImage").disabled=!image;
  if($("#imageEditMsg"))$("#imageEditMsg").textContent=image?"Current product image loaded.":"No product image set. Image is optional.";
 }
 window.openNewItemEditor=function(){
  $("#itemEditTitle").textContent="Add menu item";
  $("#editId").value="";
  if($("#editIdDisplay"))$("#editIdDisplay").value="Assigned after saving";
  $("#editName").value="";
  $("#editDescription").value="";
  $("#editBestChoice").checked=false;
  $("#editHero").checked=false;
  $("#editBadge").value="";
  $("#editNewCategory").value="";
  fillCategories("Quick Bites");
  $("#editItemType").value="single";
  setEditorFields();
  $("#editPrice").value="";
  $("#editEkla").value="";
  $("#editBondhu").value="";
  $("#editFamily").value="";
  setEditorStock("");
  resetEditorImage("");
  $("#itemEditMsg").textContent="Fill in the details below. The item will appear on the customer site after saving.";
  $("#itemEditModal").style.display="flex";
  $("#editName").focus();
 };
 if(typeof originalOpen==="function"){
  window.openItemEditor=function(id){
   originalOpen(id);
   const item=items().find(x=>String(x.id)===String(id));
   if(!item)return;
   const type=item.type?String(item.type):(item.prices?"pizza":"single");
   $("#itemEditTitle").textContent="Edit menu item";
   if($("#editIdDisplay"))$("#editIdDisplay").value=String(item.id);
   $("#editNewCategory").value="";
   fillCategories(item.category||"");
   $("#editItemType").value=type;
   setEditorFields(item);
   if(type==="pizza"){
    $("#editEkla").value=item.prices?.["Ekla Bite"]??"";
    $("#editBondhu").value=item.prices?.["Bondhu Bite"]??"";
    $("#editFamily").value=item.prices?.["Family Bite"]??"";
   }else{
    $("#editPrice").value=item.price??"";
   }
   setEditorStock(id);
   resetEditorImage(item.image||item.imageUrl||item.img||"");
  };
 }
 for(const id of ["editItemType","editCategory","editNewCategory"]){
  $("#"+id).addEventListener("input",showTypeFields);
 }
 $("#previewItemEdit").onclick=()=>window.saveItemEditor(true);
 $("#restoreItemEdit").onclick=async ()=>{
  const id=$("#editId").value;
  const output=$("#itemEditMsg");
  if(!id){output.textContent="Save an item before restoring a version.";return;}
  if(!confirm("Restore the previous published version of this item?"))return;
  const button=$("#restoreItemEdit");
  button.disabled=true;
  try{await restoreMenuVersion(id);closeItemEditor();}
  catch(error){output.textContent=error.message;}
  finally{button.disabled=false;}
 };
 editorModal.addEventListener("input",()=>{
  editorTabs.find(tab=>tab.dataset.editorTab==="preview").hidden=true;
  if(editorSection==="preview")selectEditorSection("details");
  $("#itemEditMsg").textContent="";
 });
 editorModal.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&!$("#saveItemEdit").disabled){
   event.preventDefault();
   closeItemEditor();
  }
 });
 window.saveItemEditor=async function(previewOnly=false){
  previewOnly=previewOnly===true;
  if(!window.firebaseReady||!window.db){$("#itemEditMsg").textContent="Firebase is not connected. Please refresh and sign in again.";return;}
  const oldId=String($("#editId").value||"").trim();
  const name=String($("#editName").value||"").trim();
  const category=selectedCategory();
  const type=category!=="Add-ons"&&$("#editItemType").value==="pizza"?"pizza":"single";
  const description=String($("#editDescription").value||"").trim().slice(0,700);
  if(name.length<2){editorError("details","Enter an item name with at least 2 characters.", "#editName");return;}
  if(!category){editorError("details","Choose or enter a category.", "#editCategory");return;}
  const data={
   name,description,category,type,
   bestChoice:!!$("#editBestChoice").checked,
   hero:!!$("#editHero").checked,
   badge:String($("#editBadge").value||"").trim().slice(0,24)||($("#editBestChoice").checked?"BEST CHOICE":""),
   updatedAt:firebase.firestore.FieldValue.serverTimestamp()
  };
  if(type==="pizza"){
   data.prices={
    "Ekla Bite":Number($("#editEkla").value),
    "Bondhu Bite":Number($("#editBondhu").value),
    "Family Bite":Number($("#editFamily").value)
   };
   if(Object.values(data.prices).some(v=>!Number.isFinite(v)||v<=0||v>100000)){
    editorError("pricing","Enter prices from ₹0.01 to ₹100,000 for all three pizza sizes.");return;
   }
   // Explicit overrides prevent any older static single price from leaking through.
   data.price=null;
  }else{
   const raw=String($("#editPrice").value||"").trim();
   if(/^ask$/i.test(raw))data.price="Ask";
   else{
    const value=Number(raw);
    if(!raw||!Number.isFinite(value)||value<=0||value>100000){
     editorError("pricing","Enter a price greater than ₹0 and up to ₹100,000, or type Ask.", "#editPrice");return;
    }
    data.price=value;
   }
   data.prices=null;
  }
  const sort=$("#editSortOrder").value.trim();
  const cheese=$("#editExtraCheese").value.trim();
  for(const [value,section,field] of [[sort,"stock","#editSortOrder"],[cheese,"pricing","#editExtraCheese"]]){
   if(value!==""&&(!Number.isSafeInteger(Number(value))||Number(value)<0||Number(value)>100000)){
    editorError(section,"Enter a whole number from 0 to 100,000.",field);
    return;
   }
  }
  data.sortOrder=sort===""?null:Number(sort);
  data.extraCheesePrice=cheese===""?null:Number(cheese);
  if(category==="Add-ons"){
   const prices={};
   for(const size of sizes){
    const raw=$("#editAddon"+size).value.trim();
    if(!raw)continue;
    const price=/^ask$/i.test(raw)?"Ask":Number(raw);
    if(price!=="Ask"&&(!Number.isFinite(price)||price<=0||price>100000)){
     editorError("pricing","Enter a valid add-on price or type Ask.");return;
    }
    prices[size+" Bite"]=price;
   }
   data.sizePrices=prices;
  }else data.sizePrices=null;
  const image=$("#editImageUrl").value.trim();
  if(image!==($("#editImagePreview").dataset.image||"")){
   if(image&&!/^https:\/\/[^\s]+$/i.test(image)){
    editorError("photo","Enter an HTTPS image URL, or clear the field to remove the image.", "#editImageUrl");return;
   }
   data.image=image;
   data.imageEdited=true;
  }
  const qtyRaw=String($("#editItemQty")?.value??"").trim();
  const stockData={
   active:$("#editItemActive")?!!$("#editItemActive").checked:true,
   qty:qtyRaw===""?"":Math.max(0,Number(qtyRaw))
  };
  if(stockData.qty!==""&&!Number.isFinite(stockData.qty)){ editorError("stock","Enter a valid stock quantity.", "#editItemQty");return; }
  if(previewOnly){
   const preview=$("#editor-preview");
   const itemImage=image;
   const prices=data.prices||Object.keys(data.sizePrices||{}).length&&data.sizePrices||{Price:data.price};
   preview.innerHTML=`<article class="menu-item-card"><div class="menu-item-main"><small>${esc(category)}</small><b>${esc(name)}</b><p>${esc(description)}</p>${Object.entries(prices).map(([size,price])=>`<strong>${esc(size)} · ${price==="Ask"?"On request":"₹"+esc(price)}</strong>`).join("")}<small>${stockData.active?"Available":"Out of stock"}</small></div>${itemImage?`<div class="menu-item-image"><img src="${esc(itemImage)}" alt=""></div>`:""}</article>`;
   $("#itemEditMsg").textContent="";
   const previewTab=editorTabs.find(tab=>tab.dataset.editorTab==="preview");
   previewTab.hidden=false;
   selectEditorSection("preview");
   previewTab.focus();
   return;
  }
  const save=$("#saveItemEdit");
  if(save?.disabled)return;
  if(save){save.disabled=true;save.textContent="Saving…";}
  try{
   const id=oldId||("N"+Date.now().toString(36).toUpperCase());
   data.id=id;
   await saveMenuVersion(id,data,stockData);
   if(typeof liveMenu!=="undefined")liveMenu[id]={...(liveMenu[id]||{}),...data};
   if(typeof stock!=="undefined")stock[id]={...(stock[id]||{}),...stockData};
   $("#editId").value=id;
   if($("#editIdDisplay"))$("#editIdDisplay").value=id;
   if(Object.hasOwn(data,"image")){
    if(!oldId&&$("#editImageFile").files?.[0])await window.uploadItemImage();
    else resetEditorImage(data.image);
   }else if(!oldId&&$("#editImageFile").files?.[0]){
    await window.uploadItemImage();
   }
   window.renderMenuEditor?.();
   window.renderStock?.();
   window.BakeGrillMasterUI?.refresh?.();
   window.renderMasterDashboard?.();
   const imageFailed=$("#imageEditMsg").textContent.startsWith("❌");
   $("#restoreItemEdit").hidden=false;
   $("#itemEditMsg").textContent=imageFailed?"Item published. Photo upload failed. You can retry from Product photo.":"Saved. The customer menu will update automatically.";
   if(save){save.textContent=$("#editId").value?"Save changes":"Publish item";save.disabled=false;}
  }catch(error){
   console.error("Menu item save failed:",error);
   $("#itemEditMsg").textContent="❌ Save failed: "+(error?.message||String(error));
   if(save){save.disabled=false;save.textContent=$("#editId").value?"Save changes":"Publish item";}
  }
 };
 function dateOf(value){try{const date=value&&typeof value.toDate==="function"?value.toDate():(value instanceof Date?value:new Date(value));return Number.isFinite(date.getTime())?date:null;}catch(e){return null;}}
 function dateLabel(value){const date=dateOf(value);return date?date.toLocaleString("en-IN",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}):"Not recorded";}
 window.renderOrderDetails=function(){
  const orders=Array.isArray(currentOrders)?currentOrders:[];
  const byId=new Map(orders.map(order=>[String(order.orderId),order]));
  document.querySelectorAll("#ordersGrid .order-details.open").forEach(box=>{
   if(box.querySelector(".order-detail-expanded"))return;
   const order=byId.get(box.closest("[data-order-card]").dataset.orderCard);
   if(!order)return;
   const d=order.addressDetails&&typeof order.addressDetails==="object"?order.addressDetails:{};
   const parts=[d.area||d.village||d.locality||d.suburb,d.street||d.road,d.landmark,d.postOffice,d.pincode||d.pinCode,d.city,d.district,d.state,order.deliveryAddress||order.address].filter(Boolean).map(String);
   const address=parts.filter((v,i,a)=>a.indexOf(v)===i).join(", ")||"Not recorded",eta=order.expectedDeliveryMinutes||order.estimatedDeliveryMin||order.estimatedDeliveryMax;
   const rows=[["Customer",order.name||"—"],["Phone",order.phone||"—"],["Customer ID",order.customerId||"—"],["Delivery address",address],["Road distance",orderDistanceKm(order)!==null?orderDistanceKm(order).toFixed(1)+" km":"Not recorded"],["Route estimate",order.routeDurationMin?Math.round(Number(order.routeDurationMin))+" min":"Not recorded"],["Delivery rule",order.rule||"—"],["Minimum order",order.minOrder?money(order.minOrder):"—"],["Expected delivery",eta?Number(eta)+" min":"Not set"],["Payment",order.paymentMethod||order.paymentMode||"Not recorded"],["Placed",dateLabel(order.createdAt)],["Last updated",dateLabel(order.updatedAt)]];
   const grid='<div class="order-detail-expanded"><div class="order-detail-grid">'+rows.map(([k,v])=>'<div class="order-detail-cell"><small>'+escape(k)+'</small><b>'+escape(v)+'</b></div>').join("")+'</div>';
   const lineItems=(Array.isArray(order.items)?order.items:[]).map(item=>{const extras=Array.isArray(item.extras)?item.extras.map(x=>typeof x==="string"?x:x.name).filter(Boolean).join(", "):"";return '<div class="order-detail-line"><span><b>'+escape(item.name||item.itemName||"Item")+'</b><small>'+escape([item.size,extras].filter(Boolean).join(" · "))+'</small></span><strong>'+Number(item.qty||item.quantity||1)+' × '+money(item.price||item.total||0)+'</strong></div>';}).join("");
   const itemHtml=lineItems?'<div class="order-detail-items"><b>Items in this order</b>'+lineItems+'</div>':"";
   const note=order.orderInstructions?'<div class="order-detail-note"><b>Customer instructions</b><p>'+escape(order.orderInstructions)+'</p></div>':"";
   let map="";if(order.orderType!=="takeaway"){const url=orderMapUrl(order);if(url)map='<a class="order-detail-map" href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">📍 Open delivery location in Google Maps</a>';}
   let history=Array.isArray(order.statusHistory)?order.statusHistory.slice():[];
   if(!history.length){if(order.createdAt)history.push({status:"NEW",at:dateOf(order.createdAt)?.getTime()||0});if(order.acceptedAt)history.push({status:"ACCEPTED",at:Number(order.acceptedAt)||dateOf(order.acceptedAt)?.getTime()||0});if(order.outForDeliveryAt)history.push({status:"OUT FOR DELIVERY",at:Number(order.outForDeliveryAt)||dateOf(order.outForDeliveryAt)?.getTime()||0});if(order.status&&!history.some(x=>x.status===order.status))history.push({status:order.status,at:dateOf(order.updatedAt)?.getTime()||0});}
   const timeline=history.length?'<div class="order-history"><b>Status history</b><ol>'+history.sort((a,b)=>Number(a.at||0)-Number(b.at||0)).map(x=>'<li><span>'+escape(x.status||"Status")+'</span><small>'+escape(x.at?dateLabel(x.at):"Time not recorded")+'</small></li>').join("")+'</ol></div>':"";
   box.insertAdjacentHTML("afterbegin",grid+itemHtml+note+map+timeline+"</div>");
  });
 };
})();