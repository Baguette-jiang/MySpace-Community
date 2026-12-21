package org.myspace.community;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;

public final class MainActivity extends Activity {
    private static final String HOST="appassets.androidplatform.net";
    private static final String HOME="https://"+HOST+"/index.html";
    private static final int CAMERA=1, PICK=2, EXPORT=3, NOTIFICATIONS=4;
    private final AtomicReference<String> target=new AtomicReference<>("");
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final ExecutorService aiWorker=Executors.newSingleThreadExecutor();
    private final Map<String,AiTransport> aiRequests=new ConcurrentHashMap<>();
    private final Map<String,String> replies=new ConcurrentHashMap<>();
    private LocalStore db;
    private WebView web;
    private PermissionRequest camera;
    private ValueCallback<Uri[]> picker;
    private String exportBody;
    private volatile boolean closed;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        db=new LocalStore(getApplicationContext());
        FrameLayout root=new FrameLayout(this);
        root.setFitsSystemWindows(true);
        root.setBackgroundColor(0xff214939);
        web=new WebView(this);
        root.addView(web,new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,String url) {
                return !url.equals(HOME)&&!url.startsWith(HOME+"#");
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r) {
                Uri uri=r.getUrl();
                String path=uri.getPath();
                if("GET".equals(r.getMethod())&&local(uri)&&path!=null&&path.matches("/(assets/)?[a-zA-Z0-9_.-]+")&&!path.contains("..")){
                    try{
                        Map<String,String> headers=new HashMap<>();
                        headers.put("Content-Security-Policy","default-src 'self'; script-src 'self'; connect-src 'none'; frame-src 'none'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'");
                        headers.put("Cache-Control","no-store");
                        headers.put("X-Content-Type-Options","nosniff");
                        return new WebResourceResponse(mime(path),"UTF-8",200,"OK",headers,getAssets().open(path.substring(1)));
                    }catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.<String,String>emptyMap(),new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest req) {
                String[] resources=req.getResources();
                if(camera!=null||!local(req.getOrigin())||resources.length!=1||!PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0])){
                    req.deny();return;
                }
                if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED) req.grant(resources);
                else {camera=req;requestPermissions(new String[]{Manifest.permission.CAMERA},CAMERA);}
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest req){if(req==camera)camera=null;}
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params) {
                if(picker!=null)picker.onReceiveValue(null);
                picker=cb;
                try{
                    Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    String[] accept=params.getAcceptTypes();
                    intent.setType(accept.length==1&&accept[0].startsWith("image/")?"image/*":"*/*");
                    startActivityForResult(intent,PICK);
                }catch(Exception e){picker.onReceiveValue(null);picker=null;}
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(),"MySpaceNative");
        if (state==null) readTarget(getIntent());
        web.loadUrl(HOME);
    }
    private void readTarget(Intent intent) {
        Uri uri=intent.getData();
        if (Intent.ACTION_VIEW.equals(intent.getAction()) && uri!=null && "myspace-community".equals(uri.getScheme())
                && "open".equals(uri.getAuthority()) && uri.getPathSegments().size()==1) {
            String value=uri.getLastPathSegment();
            if (value!=null && value.matches("tasks|calendar|[a-f0-9-]{36}")) target.set(value);
        }
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        readTarget(intent);
        refreshUI();
    }
    private void refreshUI() {
        if (!closed) web.evaluateJavascript("window.dispatchEvent(new Event('phone-resume'))",null);
    }
    private void reminderSettings(String action,String mode) {
        try {
            if ("allow".equals(action) && Reminders.needsPermission(this)) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFICATIONS);
                return;
            }
            Intent page;
            if ("exact".equals(action) && Build.VERSION.SDK_INT>=31) {
                page=new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getPackageName()));
            } else if ("channel".equals(action)) {
                Reminders.channels(this);
                page=new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName())
                        .putExtra(Settings.EXTRA_CHANNEL_ID,Reminders.channel(mode));
            } else {
                page=new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName());
            }
            startActivity(page);
        } catch (Exception e) {message("请在系统设置中打开自留地通用版的通知或闹钟权限");}
    }
    private static boolean local(Uri u) {
        return "https".equals(u.getScheme())&&HOST.equals(u.getHost())&&(u.getPort()==-1||u.getPort()==443);
    }
    private static String mime(String p) {
        if(p.endsWith(".html"))return "text/html";
        if(p.endsWith(".js"))return "application/javascript";
        if(p.endsWith(".svg"))return "image/svg+xml";
        if(p.endsWith(".css"))return "text/css";
        if(p.endsWith(".woff2"))return "font/woff2";
        if(p.endsWith(".woff"))return "font/woff";
        return "application/octet-stream";
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] results) {
        if (code==NOTIFICATIONS) {
            refreshUI();
            PlanReceiver.refresh(this,null);
            return;
        }
        if(code==CAMERA&&camera!=null) {
            if(results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED)camera.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else camera.deny();
            camera=null;
        }
    }
    @Override protected void onActivityResult(int code,int result,Intent data) {
        super.onActivityResult(code,result,data);
        Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
        if(uri!=null&&!"content".equals(uri.getScheme()))uri=null;
        if(code==PICK&&picker!=null){
            picker.onReceiveValue(uri==null?null:new Uri[]{uri});
            picker=null;
        }
        if(code==EXPORT&&exportBody!=null) {
            final String content=exportBody;
            final Uri dest=uri;
            exportBody=null;
            if(dest!=null)worker.execute(()->{
                try(OutputStream output=getContentResolver().openOutputStream(dest,"wt")){
                    output.write(content.getBytes(StandardCharsets.UTF_8));
                    message("已保存文件");
                }catch(Exception ex){message("保存文件失败");}
            });
        }
    }
    private void message(String msg){runOnUiThread(()->Toast.makeText(this,msg,Toast.LENGTH_SHORT).show());}

    private void deliver(String id, String result) {
        if (closed) return;
        replies.put(id, result);
        runOnUiThread(() -> {
            if (!closed) web.evaluateJavascript("window.finishExchange('" + id + "')", null);
        });
    }

    public final class Bridge {
        @JavascriptInterface public boolean integrity(){
            try{return db.getReadableDatabase().isDatabaseIntegrityOk();}
            catch(Exception e){return false;}
        }
        @JavascriptInterface public String read(boolean previous){return db.read(previous?1:0);}
        @JavascriptInterface public boolean write(String value,int revision,boolean checkpoint) {
            try{db.save(value,revision,checkpoint);}catch(Exception e){return false;}
            PlanReceiver.refresh(getApplicationContext(),null);
            return true;
        }
        @JavascriptInterface public String takeTarget(){return target.getAndSet("");}
        @JavascriptInterface public String reminderStatus(){return Reminders.status(getApplicationContext());}
        @JavascriptInterface public void openReminderSettings(String action,String mode){
            runOnUiThread(()->reminderSettings(action,mode));
        }
        @JavascriptInterface public boolean testReminder(String mode){
            try {return Reminders.test(getApplicationContext(),mode);}
            catch(Exception e) {return false;}
        }
        @JavascriptInterface public void addWidget(String type){
            runOnUiThread(()->{
                try {
                    if (Dashboard.pin(MainActivity.this,"tasks".equals(type))) return;
                } catch(Exception ignored) {}
                message("请长按桌面空白处，在小组件中找到自留地通用版");
            });
        }
        @JavascriptInterface public String take(String id){return replies.remove(id);}
        @JavascriptInterface public void send(String id,String host,int port,String pin,String token,String client,String action,String payload) {
            if(closed||!id.matches("[a-f0-9-]{36}"))return;
            worker.execute(()->{
                String reply;
                try{reply=SyncTransport.post(host,port,pin,token,client,action,payload);}
                catch(Exception e){reply="!";}
                deliver(id, reply);
            });
        }
        @JavascriptInterface public void protectAI(String id, String endpoint, String key) {
            if (closed || !id.matches("[a-f0-9-]{36}")) return;
            aiWorker.execute(() -> {
                try {
                    AiTransport.target(endpoint);
                    if (!key.matches("[!-~]{1,2048}")) throw new IllegalArgumentException();
                    deliver(id, AiVault.seal(endpoint, key));
                } catch (Exception ignored) { deliver(id, "!key"); }
            });
        }
        @JavascriptInterface public void chatAI(String id, String endpoint, String credential, boolean sealed, String payload) {
            if (closed || !id.matches("[a-f0-9-]{36}")) return;
            AiTransport request = new AiTransport();
            aiRequests.put(id, request);
            aiWorker.execute(() -> {
                try {
                    if (!aiRequests.containsKey(id)) return;
                    String key = sealed ? AiVault.open(endpoint, credential) : credential;
                    deliver(id, request.post(endpoint, key, payload));
                } catch (Exception ignored) { deliver(id, "!key"); }
                finally { aiRequests.remove(id); }
            });
        }
        @JavascriptInterface public void cancelAI(String id) {
            AiTransport request = aiRequests.remove(id);
            if (request != null) request.cancel();
        }
        @JavascriptInterface public void saveText(String name,String value){
            runOnUiThread(()->{
                if(exportBody!=null)return;
                try{
                    Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    save.addCategory(Intent.CATEGORY_OPENABLE);
                    save.setType("text/plain");
                    save.putExtra(Intent.EXTRA_TITLE,name.replace('/','_').replace('\\','_'));
                    exportBody=value;
                    startActivityForResult(save,EXPORT);
                }catch(Exception e){exportBody=null;message("无法打开系统文件选择器");}
            });
        }
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("(function(){const modal=document.querySelector('dialog[open]');if(modal){modal.dispatchEvent(new Event('cancel',{cancelable:true}));return true}if(location.hash&&location.hash!=='#home'){location.hash='home';return true}return false})()",v->{if("false".equals(v))moveTaskToBack(true);});
    }
    @Override protected void onPause(){super.onPause();web.onPause();}
    @Override protected void onResume(){
        super.onResume();
        web.onResume();
        refreshUI();
        PlanReceiver.refresh(this,null);
    }
    @Override protected void onDestroy() {
        closed=true;
        for (AiTransport request : aiRequests.values()) request.cancel();
        aiWorker.shutdownNow();
        worker.shutdownNow();
        web.removeJavascriptInterface("MySpaceNative");
        web.destroy();
        db.close();
        super.onDestroy();
    }
}
