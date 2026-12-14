package in.bakeandgrill.rider.twa;
import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.*;
import androidx.browser.customtabs.*;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;
public final class Main extends Activity {
 static final Uri HOME=Uri.parse("https://bakeandgrill.in/rider/?source=android");
 Uri target=HOME;
 boolean launched,bound;
 final CustomTabsServiceConnection connection=new CustomTabsServiceConnection(){
   public void onCustomTabsServiceConnected(ComponentName n,CustomTabsClient client){
     if(launched||isFinishing())return;
     try{
       CustomTabsSession session=client.newSession(null);
       if(session==null){fallback();return;}
       new TrustedWebActivityIntentBuilder(target).build(session).launchTrustedWebActivity(Main.this);
       launched=true;
     }catch(RuntimeException e){fallback();}
   }
   public void onServiceDisconnected(ComponentName n){}
 };
 protected void onCreate(Bundle state){
   super.onCreate(state);
   String action=getIntent().getAction();
   for(int tab=1;tab<=3;tab++)if(("in.bakeandgrill.rider.twa.TAB"+tab).equals(action))
     target=HOME.buildUpon().appendQueryParameter("tab",String.valueOf(tab)).build();
   getWindow().getDecorView().setBackgroundColor(0xff103a2b);
   String provider=CustomTabsClient.getPackageName(this,null);
   if(provider!=null)bound=CustomTabsClient.bindCustomTabsService(this,provider,connection);
   if(!bound)fallback();
   else new Handler(Looper.getMainLooper()).postDelayed(this::fallback,3500);
 }
 void fallback(){
   if(launched||isFinishing()||isDestroyed())return;
   launched=true;
   try{startActivity(new Intent(Intent.ACTION_VIEW,target));}
   catch(ActivityNotFoundException e){android.widget.Toast.makeText(this,"Install Chrome to open BG Rider",1).show();finish();}
 }
 protected void onResume(){super.onResume();if(launched)finish();}
 protected void onDestroy(){if(bound)unbindService(connection);super.onDestroy();}
}