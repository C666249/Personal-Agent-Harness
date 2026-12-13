package dev.pah.fixture;

import android.app.Activity;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteStatement;
import android.os.Bundle;
import android.util.Log;
import android.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Locale;
import java.util.UUID;
import org.json.*;

// Isolated instrumentation host. No network permission or loaded external content.
// Never expose this bridge to a browsing surface or production user database.
public final class Fixture extends Activity {
    private static final String TAG="PAHFixture";
    private SQLiteDatabase db;
    private WebView page;
    private String asset(String name) throws IOException {
        try (InputStream input=getAssets().open(name); ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            byte[] buf=new byte[8192];
            for (int n;(n=input.read(buf))>0;) out.write(buf,0,n);
            return out.toString("UTF-8");
        }
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        db=openOrCreateDatabase("fixture.db",MODE_PRIVATE,null);
        db.execSQL("CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT NOT NULL,rev INTEGER NOT NULL)");
        page=new WebView(this);
        WebSettings settings=page.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        page.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {return true;}
        });
        page.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage msg) {
                Log.i(TAG,msg.message()+" (line "+msg.lineNumber()+")");
                return true;
            }
        });
        page.addJavascriptInterface(new Native(),"Native");
        setContentView(page);
        String stage=getIntent().getStringExtra("stage");
        if (stage==null||!stage.matches("choose|dispatch|recover|readback")) stage="choose";
        try {
            String html="<meta name='viewport' content='width=device-width,initial-scale=1'>"+
              "<meta http-equiv='Content-Security-Policy' content=\"default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline'\">"+
              "<style>body{font:20px sans-serif;padding:15px}button{position:fixed;inset:40% 10%;font:24px sans-serif}</style>"+
              "<main id='screen'></main><script>const stage='"+stage+"';\n"+
              asset("pah.js")+"\n"+asset("exercise.js")+"</script>";
            Log.i(TAG,"WEBVIEW "+WebView.getCurrentWebViewPackage().versionName+" PID "+android.os.Process.myPid());
            page.loadDataWithBaseURL("https://pah.invalid/",html,"text/html","UTF-8",null);
        } catch (Exception e) {throw new IllegalStateException(e);}
    }
    private static String hex(byte[] bytes) {
        StringBuilder s=new StringBuilder();
        for (byte b:bytes) s.append(String.format(Locale.ROOT,"%02x",b & 255));
        return s.toString();
    }
    public final class Native {
        @JavascriptInterface public String uuid() {return UUID.randomUUID().toString();}
        @JavascriptInterface public String nonce() {byte[] b=new byte[16];new SecureRandom().nextBytes(b);return hex(b);}
        @JavascriptInterface public String sha256(String s) throws Exception {
            return hex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
        }
        @JavascriptInterface public String read(String k) throws Exception {
            try (Cursor row=db.rawQuery("SELECT v,rev FROM kv WHERE k=?",new String[]{k})) {
                if(!row.moveToFirst()) return "";
                return new JSONArray().put(row.getString(0)).put(row.getLong(1)).toString();
            }
        }
        @JavascriptInterface public String keys(String start,String end,String after,int limit) throws Exception {
            JSONArray keys=new JSONArray();
            try (Cursor rows=db.rawQuery("SELECT k FROM kv WHERE k>=? AND k<? AND k>? ORDER BY k LIMIT ?",
                 new String[]{start,end,after,Integer.toString(limit)})) {
                while(rows.moveToNext()) keys.put(rows.getString(0));
            }
            return keys.toString();
        }
        // Compare and write all modified rows in one native transaction.
        @JavascriptInterface public boolean commit(String changes) throws Exception {
            JSONArray ops=new JSONArray(changes);
            db.beginTransaction();
            try {
                for (int i=0;i<ops.length();i++) {
                    JSONArray op=ops.getJSONArray(i);
                    long rev=op.getLong(2);
                    try (SQLiteStatement statement=db.compileStatement(rev==0?
                        "INSERT OR IGNORE INTO kv(v,k,rev) VALUES(?,?,1)":
                        "UPDATE kv SET v=?,rev=rev+1 WHERE k=? AND rev=?")) {
                        statement.bindString(1,op.getString(1));
                        statement.bindString(2,op.getString(0));
                        if(rev!=0) statement.bindLong(3,rev);
                        if(statement.executeUpdateDelete()!=1) return false;
                    }
                }
                db.setTransactionSuccessful();
                return true;
            } finally {db.endTransaction();}
        }
    }
}
