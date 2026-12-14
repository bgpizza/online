package in.bakeandgrill.rider.twa;
import android.app.*;
import android.os.*;
import android.content.*;
import android.Manifest;
public final class Consent extends Activity {
 String code;
 protected void onCreate(Bundle b){
   super.onCreate(b);
   code=getIntent().getStringExtra("code");
   if(code==null||!code.matches("[a-zA-Z0-9_-]{43}")){finish();return;}
   new AlertDialog.Builder(this).setTitle("BG Rider • Live GPS")
    .setMessage("Start only if you requested this in your Bake & Grill rider account. Your location will be shared with the shop and customer during this delivery, including when the phone is locked. Stop from the notification at any time. Maximum 2 hours.")
    .setNegativeButton("Cancel",(d,w)->finish()).setOnCancelListener(d->finish())
    .setPositiveButton("Start GPS",(d,w)->requestPermissions(Build.VERSION.SDK_INT>=33?
      new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.POST_NOTIFICATIONS}:
      new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},1)).show();
 }
 public void onRequestPermissionsResult(int request,String[] p,int[] results){
   super.onRequestPermissionsResult(request,p,results);
   if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==0&&getSystemService(NotificationManager.class).areNotificationsEnabled()){
     try{startForegroundService(new Intent(this,TripService.class).putExtra("code",code));}
     catch(RuntimeException e){android.widget.Toast.makeText(this,"Could not start GPS. Reopen BG Rider.",1).show();}
   }else android.widget.Toast.makeText(this,"Allow precise location and notifications for live GPS.",1).show();
   finish();
 }
}