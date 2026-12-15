package main
import(
 _ "embed"
 "fmt"
 "strings"
)
//go:embed connection.js
var connect string
//go:embed bills.js
var bills string
func patch(src string)(out string,err error){
 defer func(){if e:=recover();e!=nil{out="";err=fmt.Errorf("Unsupported register (%v). No change made.",e)}}()
 s:=strings.ReplaceAll(src,"\r\n","\n")
 if strings.Contains(s,"BG Bill Sync v2"){return "",fmt.Errorf("Update already installed.")}
 replace:=func(a,b string){if strings.Count(s,a)!=1{panic(a)};s=strings.Replace(s,a,b,1)}
 region:=func(a,b,c string){i:=strings.Index(s,a);if i<0{panic(a)};j:=strings.Index(s[i:],b);if j<0{panic(b)};s=s[:i]+c+s[i+j:]}
 defer func(){if err==nil{
 s=out
 replace("webLogin,webRefresh,webDisconnect,webOpen,","webLogin,webRefresh,webDisconnect,webLinkBill,webOpen,")
 replace("money(Math.round(Number(o.total)*100)),(linked?", "esc(posSyncLabel(o,linked)),(posCanLink(o)?btn('Link existing bill','webLinkBill',o.orderId)+' ':'')+(linked?")
 if strings.Contains(s,"BG Sync · For PIN")}{replace("BG Sync · For PIN", "BG Sync 2 · For a separate New Sale use Link existing bill. For PIN")}
 out=s
 }}()
 if strings.Contains(s,"BG Register Link 20261215"){region("function posBillData(","let webStockBusy=",bills+"\n");return s,nil}
 if !strings.Contains(s,"posSession")&&strings.Contains(s,"const posBridgeOrigin='https://bakeandgrill.in';")&&strings.Contains(s,"const loyaltyDiscount=")&&strings.Contains(s,"const redeemedPoints="){
 replace("popup.postMessage({type:'bg-pos-hello',nonce},posBridgeOrigin)","popup.postMessage({type:'bg-pos-hello',nonce,billSync:2},posBridgeOrigin)")
 replace("pair=2&promo=20261126","pair=6&promo=20261215")
 replace("['runQuery','batchGet','commit']","['runQuery','batchGet','commit','syncPosBill']")
 replace("return {...order,orderId:id,updateTime:row.document.updateTime}","return {...order,orderId:id,posDocId:row.document.name.split('/').pop(),updateTime:row.document.updateTime}")
 replace("Orders check every 5 seconds","BG Sync 2 · For a separate New Sale use Link existing bill. Orders check every 5 seconds")
 legacy:=strings.NewReplacer("posSession","webSession","isOwner()","Boolean(webSession)").Replace(bills)
 region("async function syncWebsiteReceipts()","let webStockBusy=",legacy+"\n")
 return s,nil
 }
 for _,v:=range []string{"function endPosSession()", "const isOwner=", "function closeWebPair()", "const orderTotal =", "const loyaltyDiscount=", "const redeemedPoints=", "function webPost(", "function receiveWebMessage(", "function syncWebsiteReceipts()", "function webPublishStock(", "function refreshPosActivity()", "function loginPos("}{if !strings.Contains(s,v){panic(v)}}
 start:="function webLogin("
 if strings.Contains(s,"function savedAutoRegisterKey()"){start="function savedAutoRegisterKey()"}
 region(start,"async function webRefresh()",connect+"\n")
 region("function webDisconnect()","function stopWebsite(forget)", "function webDisconnect(){if(isOwner())stopWebsite(true)}\n")
 i:=strings.Index(s,"async function webRefresh()")
 j:=strings.Index(s[i:],"function webDisconnect(")
 if j<0{panic("webDisconnect")}
 k:=strings.Index(s[i+j:],"const allowedWebStatus=");if k<0{panic("allowed status")};s=s[:i+j]+s[i+j+k:]
 region("async function syncWebsiteReceipts()","let webStockBusy=",bills+"\n")
 region("  }else if(m.type==='bg-pos-connected'&&!webSession){","    clearInterval(webPair.timer);",`  }else if(m.type==='bg-pos-expired'){
    stopWebsite(false);webMessage='Owner sign-in required. Automatic retry pending.';return;
  }else if(m.type==='bg-pos-connected'&&!webSession){
    if(!webPair.auto&&!isOwner()){stopWebsite(false);return}
    if(webPair.auto&&!m.remembered){stopWebsite(false);return}
    try{if(m.remembered)localStorage.setItem('bgAutoRegister',webPair.registerKey);else localStorage.removeItem('bgAutoRegister')}catch{}
    webSession={trusted:m.remembered===true};nextPairTry=0;
`)
 replace("['runQuery','batchGet','commit']","['runQuery','batchGet','commit','syncPosBill']")
 replace("return {...order,orderId:id,updateTime:row.document.updateTime}","return {...order,orderId:id,posDocId:row.document.name.split('/').pop(),updateTime:row.document.updateTime}")
 region("  if(!webPair||webPair.window.closed){","  webBusy=session;","  if(!webPair||webPair.window.closed){stopWebsite(false);restoreWebsite();return;}\n")
 s=strings.ReplaceAll(s,"  if(webPair||webSession)stopWebsite(false);\n","")
 replace("  posSession=null;\n","  posSession=null;\n  if((webPair||webSession)&&!webSession?.trusted&&!webPair?.auto)stopWebsite(false);\n")
 s=strings.ReplaceAll(s,"    restoreWebsite();\n","")
 replace("    posSession=actor;","    posSession=actor;\n    restoreWebsite();")
 replace("    if(newOrders&&page!==","    if(posSession&&newOrders&&page!==")
 replace("  const controls=offline?(webSession?", "  const controls=!isOwner()?(webSession?btn('Refresh','webRefresh'):'Owner connection required'):offline?(webSession?")
 replace("Orders check every 5 seconds while the connection is active.", "BG Sync · For PIN logout sync, connect as Owner and select Remember. Keep both windows open. Orders check every 5 seconds.")
 replace("  const handler=hasOwn(actions,button.dataset.act)", "  if(['webLogin','webDisconnect','webPublishStock','webAutoStock'].includes(button.dataset.act)&&!isOwner())return;\n  const handler=hasOwn(actions,button.dataset.act)")
 replace("setInterval(showClock,30000);","setInterval(showClock,30000);\nsetTimeout(restoreWebsite,500);")
 return s,nil
}
