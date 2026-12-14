package in.bakeandgrill.rider.twa;
import android.app.*;
import android.content.*;
import android.os.*;
import android.location.*;
import android.content.pm.ServiceInfo;
import java.util.concurrent.*;
import java.util.UUID;
import javax.net.ssl.HttpsURLConnection;
import java.net.URL;
import org.json.*;
public final class TripService extends Service implements LocationListener {
 static final String CHANNEL="trip_gps";
 final Handler main=new Handler(Looper.getMainLooper());
 final ExecutorService worker=Executors.newSingleThreadExecutor();
 LocationManager manager;
 NotificationManager notifications;
 volatile String code;
 String device;
 Location last;
 long end,lastSend,lastOk;
 boolean sending;
 public IBinder onBind(Intent i){return null;}
 Notification notice(String label){
   PendingIntent stop=PendingIntent.getService(this,0,new Intent(this,TripService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE);
   PendingIntent open=PendingIntent.getActivity(this,1,new Intent(this,Main.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED),PendingIntent.FLAG_IMMUTABLE);
   return new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.ic_menu_mylocation)
     .setContentIntent(open).setContentTitle("BG Rider • Background GPS").setContentText(label).setOngoing(true).setOnlyAlertOnce(true)
     .addAction(new Notification.Action.Builder((android.graphics.drawable.Icon)null,"Stop GPS",stop).build()).build();
 }
 public int onStartCommand(Intent intent,int flags,int id){
   if(intent==null||"stop".equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
   code=intent.getStringExtra("code"); device=UUID.randomUUID().toString();
   manager=getSystemService(LocationManager.class); notifications=getSystemService(NotificationManager.class);
   notifications.createNotificationChannel(new NotificationChannel(CHANNEL,"Delivery GPS",NotificationManager.IMPORTANCE_LOW));
   try{
     if(!notifications.areNotificationsEnabled()||notifications.getNotificationChannel(CHANNEL).getImportance()==0){stopSelf();return START_NOT_STICKY;}
     Notification n=notice("Connecting to delivery…");
     if(Build.VERSION.SDK_INT>=29)startForeground(44,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);else startForeground(44,n);
     manager.removeUpdates(this);main.removeCallbacksAndMessages(null);
     connected=false;sending=false;last=null;lastSend=0;lastOk=SystemClock.elapsedRealtime();end=lastOk+7200000;
     transmit(null);
     main.postDelayed(tick,15000);
   }catch(RuntimeException ex){stopSelf();}
   return START_NOT_STICKY;
 }
 void locate(){
   try{
     for(String provider:new String[]{LocationManager.GPS_PROVIDER,LocationManager.NETWORK_PROVIDER})
       if(manager.getAllProviders().contains(provider))manager.requestLocationUpdates(provider,12000,0f,this);
   }catch(SecurityException e){stopSelf();}
 }
 final Runnable tick=new Runnable(){public void run(){
   long now=SystemClock.elapsedRealtime();
   if(now>=end||now-lastOk>120000||!notifications.areNotificationsEnabled()||notifications.getNotificationChannel(CHANNEL).getImportance()==0){stopSelf();return;}
   if(!sending&&now-lastSend>=11500)transmit(last);
   main.postDelayed(this,15000);
 }};
 public void onLocationChanged(Location loc){
   last=loc;
   if(!sending&&SystemClock.elapsedRealtime()-lastSend>11000)transmit(loc);
 }
 public void onProviderEnabled(String s){}
 public void onProviderDisabled(String s){}
 public void onStatusChanged(String s,int i,Bundle b){}
 boolean connected;
 void transmit(Location loc){
   final String key=code,instance=device;
   final long age=loc==null?Long.MAX_VALUE:SystemClock.elapsedRealtime()-loc.getElapsedRealtimeNanos()/1000000;
   final boolean valid=age>=0&&age<30000&&loc.getAccuracy()<=100;
   lastSend=SystemClock.elapsedRealtime();sending=true;
   worker.execute(()->{
     HttpsURLConnection con=null;
     int status=0;
     try{
       con=(HttpsURLConnection)new URL("https://us-central1-bake-grill.cloudfunctions.net/riderNativeFixV1").openConnection();
       con.setInstanceFollowRedirects(false);con.setConnectTimeout(8000);con.setReadTimeout(8000);
       con.setRequestMethod("POST");con.setDoOutput(true);
       con.setRequestProperty("Content-Type","application/json");
       con.setRequestProperty("Authorization","Bearer "+key);
       JSONObject obj=new JSONObject().put("instance",instance);
       if(valid)obj.put("lat",loc.getLatitude()).put("lng",loc.getLongitude()).put("fix",loc.getTime());
       try(java.io.OutputStream out=con.getOutputStream()){out.write(obj.toString().getBytes("UTF-8"));}
       status=con.getResponseCode();
     }catch(Exception ignored){}finally{if(con!=null)con.disconnect();}
     final int response=status;
     main.post(()->{
       if(code==null||!instance.equals(device))return;
       sending=false;
       if(response>=400&&response<500&&response!=429){stopSelf();return;}
       if(response==200){
         lastOk=SystemClock.elapsedRealtime();
         if(!connected){connected=true;lastSend=0;locate();}
       }
       notifications.notify(44,notice(response!=200?"Reconnecting…":valid?"Sharing with shop and customer":"Waiting for precise location"));
     });
   });
 }
 public void onDestroy(){
   code=null;main.removeCallbacksAndMessages(null);
   if(manager!=null)manager.removeUpdates(this);
   worker.shutdownNow();stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();
 }
}