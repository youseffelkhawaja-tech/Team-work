package com.cutroom.app;

import android.app.Activity;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;

public class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> chooser;
    private static final int PICK = 77;
    private OutputStream out;
    private Uri outUri;
    private String outName;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.parseColor("#0f1115"));
        getWindow().setNavigationBarColor(Color.parseColor("#0f1115"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0f1115"));
        web.setKeepScreenOn(true);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("appassets.local".equals(u.getHost())) {
                    String p = u.getPath();
                    if (p == null || p.equals("/")) p = "/index.html";
                    try {
                        InputStream in;
                        if (p.startsWith("/cache/")) in = new FileInputStream(new File(getCacheDir(), "dl/" + new File(p).getName()));
                        else in = getAssets().open(p.substring(1));
                        String mime = mimeOf(p);
                        WebResourceResponse res = new WebResourceResponse(mime, "utf-8", in);
                        HashMap<String,String> h = new HashMap<>();
                        h.put("Access-Control-Allow-Origin", "*");
                        res.setResponseHeaders(h);
                        return res;
                    } catch (Exception e) { return null; }
                }
                return null;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                String[] types = p.getAcceptTypes();
                if (types != null && types.length > 0 && types[0] != null && !types[0].isEmpty()) {
                    String[] t = types[0].contains(",") ? types[0].split(",") : types;
                    i.putExtra(Intent.EXTRA_MIME_TYPES, t);
                }
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(i, PICK); } catch (Exception e) { chooser = null; return false; }
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest r) { r.deny(); }
        });
        web.loadUrl("https://appassets.local/index.html");
    }

    @Override protected void onActivityResult(int code, int res, Intent d) {
        if (code == PICK && chooser != null) {
            Uri[] r = null;
            if (res == RESULT_OK && d != null) {
                if (d.getClipData() != null) {
                    int n = d.getClipData().getItemCount();
                    r = new Uri[n];
                    for (int k = 0; k < n; k++) r[k] = d.getClipData().getItemAt(k).getUri();
                } else if (d.getData() != null) r = new Uri[]{d.getData()};
            }
            chooser.onReceiveValue(r);
            chooser = null;
        }
        super.onActivityResult(code, res, d);
    }

    @Override public void onBackPressed() { moveTaskToBack(true); }

    static String mimeOf(String p) {
        String q = p.toLowerCase();
        if (q.endsWith(".html")) return "text/html";
        if (q.endsWith(".js")) return "text/javascript";
        if (q.endsWith(".json")) return "application/json";
        if (q.endsWith(".png")) return "image/png";
        if (q.endsWith(".jpg") || q.endsWith(".jpeg")) return "image/jpeg";
        if (q.endsWith(".ogg")) return "audio/ogg";
        if (q.endsWith(".mp3")) return "audio/mpeg";
        if (q.endsWith(".wav")) return "audio/wav";
        if (q.endsWith(".mp4")) return "video/mp4";
        if (q.endsWith(".webm")) return "video/webm";
        if (q.endsWith(".ttf")) return "font/ttf";
        if (q.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    class Bridge {
        SharedPreferences sp() { return getSharedPreferences("cr", MODE_PRIVATE); }
        @JavascriptInterface public String getPref(String k) { return sp().getString("p_" + k, ""); }
        @JavascriptInterface public void setPref(String k, String v) { sp().edit().putString("p_" + k, v).apply(); }
        @JavascriptInterface public String httpGet(String url, String hname, String hval) {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000); c.setReadTimeout(30000);
                c.setRequestProperty("User-Agent", "CutRoom/1.0");
                if (hname != null && !hname.isEmpty()) c.setRequestProperty(hname, hval);
                int code = c.getResponseCode();
                InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] b = new byte[8192]; int n;
                while (in != null && (n = in.read(b)) > 0) bo.write(b, 0, n);
                return "{\"status\":" + code + ",\"body\":" + org.json.JSONObject.quote(bo.toString("UTF-8")) + "}";
            } catch (Exception e) { return "{\"status\":0,\"body\":" + org.json.JSONObject.quote(String.valueOf(e)) + "}"; }
        }
        @JavascriptInterface public String httpPost(String url, String body, String hname, String hval) {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000); c.setReadTimeout(90000);
                c.setRequestMethod("POST"); c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                if (hname != null && !hname.isEmpty()) c.setRequestProperty(hname, hval);
                OutputStream os = c.getOutputStream(); os.write(body.getBytes("UTF-8")); os.close();
                int code = c.getResponseCode();
                InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] b = new byte[8192]; int n;
                while (in != null && (n = in.read(b)) > 0) bo.write(b, 0, n);
                return "{\"status\":" + code + ",\"body\":" + org.json.JSONObject.quote(bo.toString("UTF-8")) + "}";
            } catch (Exception e) { return "{\"status\":0,\"body\":" + org.json.JSONObject.quote(String.valueOf(e)) + "}"; }
        }
        @JavascriptInterface public long download(String url, String name) {
            try {
                File d = new File(getCacheDir(), "dl"); d.mkdirs();
                File f = new File(d, new File(name).getName());
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000); c.setReadTimeout(60000);
                c.setRequestProperty("User-Agent", "CutRoom/1.0");
                if (c.getResponseCode() >= 400) return -1;
                InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(f);
                byte[] b = new byte[65536]; int n; long tot = 0;
                while ((n = in.read(b)) > 0) { fo.write(b, 0, n); tot += n; if (tot > 300L * 1048576) break; }
                fo.close(); in.close();
                return tot;
            } catch (Exception e) { return -1; }
        }
        @JavascriptInterface public String getKey() { return sp().getString("k", ""); }
        @JavascriptInterface public void setKey(String k) { sp().edit().putString("k", k).apply(); }
        @JavascriptInterface public boolean begin(String name, String mime) {
            try {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Video.Media.DISPLAY_NAME, name);
                v.put(MediaStore.Video.Media.MIME_TYPE, mime);
                v.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/CutRoom");
                v.put(MediaStore.Video.Media.IS_PENDING, 1);
                outUri = getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, v);
                out = getContentResolver().openOutputStream(outUri);
                outName = name;
                return true;
            } catch (Exception e) { return false; }
        }
        @JavascriptInterface public boolean append(String b64) {
            try { out.write(Base64.decode(b64, Base64.DEFAULT)); return true; } catch (Exception e) { return false; }
        }
        @JavascriptInterface public boolean finish() {
            try {
                out.close();
                ContentValues v = new ContentValues();
                v.put(MediaStore.Video.Media.IS_PENDING, 0);
                getContentResolver().update(outUri, v, null, null);
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "تم الحفظ في المعرض: Movies/CutRoom", Toast.LENGTH_LONG).show());
                return true;
            } catch (Exception e) { return false; }
        }
    }
}
