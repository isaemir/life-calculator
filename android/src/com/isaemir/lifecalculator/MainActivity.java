package com.isaemir.lifecalculator;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Life Calculator: telefondaki web uygulamasını (assets/www) tam ekran gösterir.
 * Veriler telefonun içinde kalır; internet gerekmez.
 */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final String START = "https://" + HOST + "/www/index.html";
    static final int REQ_PICK = 41;
    static final int REQ_SAVE = 42;
    static final int REQ_NOTIFY = 43;
    static final String NOTIFY_PERMISSION = "android.permission.POST_NOTIFICATIONS";
    /* Kurlar yalnız bu adreslerden alınır */
    static final Set<String> RATE_HOSTS = new HashSet<String>(Arrays.asList("finans.truncgil.com", "api.frankfurter.dev", "xaus.com", "api.coinbase.com"));

    WebView web;
    ValueCallback<Uri[]> pickCallback;
    Uri cameraUri;
    File pendingSave;
    String pendingSaveId;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        clearShareDir();
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0A0A0B"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setMediaPlaybackRequiresUserGesture(false);

        web.addJavascriptInterface(new Bridge(), "LCAndroid");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        String tab = Reminders.safeTab(getIntent() == null ? null : getIntent().getStringExtra("tab"));
        web.loadUrl(tab == null ? START : START + "?tab=" + tab + "&intro=0");
    }

    /* Bildirime dokununca uygulama açıksa ilgili sekmeye geç */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String tab = Reminders.safeTab(intent == null ? null : intent.getStringExtra("tab"));
        if (tab != null && web != null) web.evaluateJavascript("window.LCGoTab&&window.LCGoTab('" + tab + "')", null);
    }

    /* ---------- Sayfa yaşam döngüsü ---------- */
    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) {
            web.evaluateJavascript("window.LCNativeHidden&&window.LCNativeHidden(true)", null);
            web.onPause();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.onResume();
            web.evaluateJavascript("window.LCNativeHidden&&window.LCNativeHidden(false)", null);
        }
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /* Geri tuşu: önce uygulama içindeki pencere/sayfa kapanır, en son uygulamadan çıkılır */
    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript("(function(){try{return window.LCBack&&window.LCBack()?'1':'0'}catch(e){return '0'}})()",
            new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String value) {
                    if (value == null || !value.contains("1")) {
                        MainActivity.super.onBackPressed();
                    }
                }
            });
    }

    /* ---------- Sayfa dosyaları telefonun içinden gelir ---------- */
    class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String path = u.getPath();
            if (path == null || !path.startsWith("/www/") || path.contains("..")) return notFound();
            try {
                InputStream in = getAssets().open(path.substring(1));
                String mime = mimeFor(path);
                WebResourceResponse r = new WebResourceResponse(mime, mime.startsWith("text/") || mime.contains("json") ? "UTF-8" : null, in);
                Map<String, String> headers = new HashMap<String, String>();
                headers.put("Cache-Control", "no-cache");
                r.setResponseHeaders(headers);
                return r;
            } catch (IOException e) {
                return notFound();
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (HOST.equals(u.getHost())) return false;
            openExternal(u);
            return true;
        }
    }

    static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
    }

    static String mimeFor(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".webmanifest")) return "application/manifest+json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".woff")) return "font/woff";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    void openExternal(Uri u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Bağlantı açılamadı", Toast.LENGTH_SHORT).show();
        }
    }

    /* ---------- Dosya seçme (yedek geri yükleme, yemek fotoğrafı) ---------- */
    class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (pickCallback != null) pickCallback.onReceiveValue(null);
            pickCallback = callback;
            boolean image = false;
            String[] types = params.getAcceptTypes();
            if (types != null) {
                for (String t : types) {
                    if (t != null && t.startsWith("image")) image = true;
                }
            }
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            pick.setType(image ? "image/*" : "*/*");
            Intent chooser = Intent.createChooser(pick, image ? "Fotoğraf seç" : "Dosya seç");
            cameraUri = null;
            if (image) {
                try {
                    File photo = new File(shareDir(), "kamera-" + System.currentTimeMillis() + ".jpg");
                    cameraUri = FilesProvider.uriFor(photo);
                    Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    cam.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
                    cam.setClipData(ClipData.newRawUri("", cameraUri));
                    cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { cam });
                } catch (Exception e) {
                    cameraUri = null;
                }
            }
            try {
                startActivityForResult(chooser, REQ_PICK);
                return true;
            } catch (ActivityNotFoundException e) {
                pickCallback = null;
                callback.onReceiveValue(null);
                return true;
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_PICK) {
            ValueCallback<Uri[]> cb = pickCallback;
            pickCallback = null;
            if (cb == null) return;
            Uri[] result = null;
            if (resultCode == RESULT_OK) {
                if (data != null && data.getData() != null) {
                    result = new Uri[] { data.getData() };
                } else if (data != null && data.getClipData() != null && data.getClipData().getItemCount() > 0
                        && data.getClipData().getItemAt(0).getUri() != null
                        && !data.getClipData().getItemAt(0).getUri().equals(cameraUri)) {
                    result = new Uri[] { data.getClipData().getItemAt(0).getUri() };
                } else if (cameraUri != null && FilesProvider.fileFor(this, cameraUri).length() > 0) {
                    result = new Uri[] { cameraUri };
                }
            }
            cb.onReceiveValue(result);
            return;
        }
        if (requestCode == REQ_SAVE) {
            boolean ok = false;
            if (resultCode == RESULT_OK && data != null && data.getData() != null && pendingSave != null) {
                try {
                    copy(new FileInputStream(pendingSave), getContentResolver().openOutputStream(data.getData()));
                    ok = true;
                } catch (Exception e) {
                    ok = false;
                }
            }
            fileDone(pendingSaveId, ok);
            pendingSave = null;
            pendingSaveId = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    /* ---------- Sayfanın çağırdığı yerel işlevler ---------- */
    class Bridge {
        @JavascriptInterface
        public String platform() {
            return "android";
        }

        /* Yedek, Excel: "Farklı kaydet" penceresi. Takvim dosyası: takvim uygulaması. */
        @JavascriptInterface
        public void saveFile(final String id, final String name, final String mime, final String base64, final String title) {
            final File f;
            try {
                f = writeShareFile(name, base64);
            } catch (Exception e) {
                fileDone(id, false);
                return;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    String type = (mime == null || mime.length() == 0) ? "application/octet-stream" : mime;
                    if (type.startsWith("text/calendar")) {
                        openCalendar(f, id);
                        return;
                    }
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType(type);
                    i.putExtra(Intent.EXTRA_TITLE, f.getName());
                    pendingSave = f;
                    pendingSaveId = id;
                    try {
                        startActivityForResult(i, REQ_SAVE);
                    } catch (ActivityNotFoundException e) {
                        pendingSave = null;
                        pendingSaveId = null;
                        share(f, type, title, id);
                    }
                }
            });
        }

        /* Yemek fotoğrafı gibi dosyaları başka uygulamaya gönderir (ChatGPT, Gemini...) */
        @JavascriptInterface
        public void shareFile(final String id, final String name, final String mime, final String base64, final String text) {
            final File f;
            try {
                f = writeShareFile(name, base64);
            } catch (Exception e) {
                fileDone(id, false);
                return;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    share(f, mime, text, id);
                }
            });
        }

        /* Ders zamanlayıcısı çalışırken ekran kararmasın */
        @JavascriptInterface
        public void keepScreenOn(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        /* Hatırlatma listesi: telefon zamanı gelince bildirim gösterir (uygulama kapalıyken de) */
        @JavascriptInterface
        public void schedule(final String json) {
            Reminders.save(getApplicationContext(), json);
        }

        /* Kur alarmları: telefon uygulama kapalıyken de yaklaşık 15 dakikada bir bakar */
        @JavascriptInterface
        public void setFxAlerts(final String json) {
            FxAlerts.save(getApplicationContext(), json);
        }

        /* Uygulama kapalıyken çalan kur alarmları (okununca silinir) */
        @JavascriptInterface
        public String fxFired() {
            return FxAlerts.takeFired(getApplicationContext());
        }

        /* Android 13 ve sonrası: bildirim izni iste */
        @JavascriptInterface
        public void requestNotify() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    askNotifyPermission();
                }
            });
        }

        /* Altın ve döviz kurları (tarayıcı başka sitelerden okumaya izin vermediği için telefon alır) */
        @JavascriptInterface
        public void httpGet(final String id, final String url) {
            final String safe = id == null ? "" : id.replaceAll("[^0-9A-Za-z_-]", "");
            new Thread(new Runnable() {
                @Override
                public void run() {
                    int status = 0;
                    String body = "";
                    HttpURLConnection con = null;
                    try {
                        URL u = new URL(url);
                        if (!"https".equals(u.getProtocol()) || !RATE_HOSTS.contains(u.getHost())) throw new IOException("izin yok");
                        con = (HttpURLConnection) u.openConnection();
                        con.setConnectTimeout(8000);
                        con.setReadTimeout(8000);
                        con.setRequestProperty("Accept", "application/json");
                        con.setRequestProperty("User-Agent", "LifeCalculator-Android");
                        status = con.getResponseCode();
                        InputStream in = status >= 400 ? con.getErrorStream() : con.getInputStream();
                        body = in == null ? "" : readText(in, 2000000);
                    } catch (Exception e) {
                        status = 0;
                        body = "";
                    } finally {
                        if (con != null) con.disconnect();
                    }
                    final String js = "window.LCHttpDone&&window.LCHttpDone('" + safe + "'," + status + "," + JSONObject.quote(body) + ")";
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (web != null) web.evaluateJavascript(js, null);
                        }
                    });
                }
            }).start();
        }

        /* Durum çubuğu ve alt çubuk temanın rengini alır */
        @JavascriptInterface
        public void setBars(final String color, final boolean light) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    applyBars(color, light);
                }
            });
        }
    }

    void askNotifyPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(NOTIFY_PERMISSION) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { NOTIFY_PERMISSION }, REQ_NOTIFY);
            return;
        }
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        notifyResult(nm == null || nm.areNotificationsEnabled());
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_NOTIFY) {
            notifyResult(grantResults != null && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED);
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    void notifyResult(boolean ok) {
        if (web != null) web.evaluateJavascript("window.LCNotifyPermission&&window.LCNotifyPermission(" + ok + ")", null);
    }

    static String readText(InputStream in, int limit) throws IOException {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                if (out.size() > limit) throw new IOException("çok büyük");
            }
            return new String(out.toByteArray(), "UTF-8");
        } finally {
            in.close();
        }
    }

    void applyBars(String color, boolean light) {
        int c;
        try {
            c = Color.parseColor(color);
        } catch (Exception e) {
            return;
        }
        Window w = getWindow();
        w.setStatusBarColor(c);
        w.setNavigationBarColor(c);
        if (web != null) web.setBackgroundColor(c);
        View decor = w.getDecorView();
        int flags = decor.getSystemUiVisibility();
        if (light) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        else flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= 26) {
            if (light) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            else flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        decor.setSystemUiVisibility(flags);
    }

    void share(File f, String mime, String text, String id) {
        Uri u = FilesProvider.uriFor(f);
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType((mime == null || mime.length() == 0) ? "application/octet-stream" : mime);
        send.putExtra(Intent.EXTRA_STREAM, u);
        if (text != null && text.length() > 0) send.putExtra(Intent.EXTRA_TEXT, text);
        send.setClipData(ClipData.newRawUri("", u));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivity(Intent.createChooser(send, "Gönder"));
            fileDone(id, true);
        } catch (ActivityNotFoundException e) {
            fileDone(id, false);
        }
    }

    void openCalendar(File f, String id) {
        Uri u = FilesProvider.uriFor(f);
        Intent view = new Intent(Intent.ACTION_VIEW);
        view.setDataAndType(u, "text/calendar");
        view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivity(view);
            fileDone(id, true);
        } catch (ActivityNotFoundException e) {
            share(f, "text/calendar", null, id);
        }
    }

    void fileDone(final String id, final boolean ok) {
        if (id == null) return;
        final String safe = id.replaceAll("[^0-9A-Za-z_-]", "");
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (web != null) web.evaluateJavascript("window.LCFileDone&&window.LCFileDone('" + safe + "'," + ok + ")", null);
            }
        });
    }

    /* ---------- Geçici paylaşım klasörü ---------- */
    File shareDir() {
        File d = new File(getCacheDir(), FilesProvider.DIR);
        if (!d.exists()) d.mkdirs();
        return d;
    }

    void clearShareDir() {
        File[] old = shareDir().listFiles();
        if (old == null) return;
        for (File f : old) f.delete();
    }

    File writeShareFile(String name, String base64) throws IOException {
        String safe = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        if (safe.length() == 0) safe = "dosya";
        File f = new File(shareDir(), safe);
        byte[] bytes = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
        FileOutputStream out = new FileOutputStream(f);
        try {
            out.write(bytes);
        } finally {
            out.close();
        }
        return f;
    }

    static void copy(InputStream in, OutputStream out) throws IOException {
        if (out == null) {
            in.close();
            throw new IOException("Hedef açılamadı");
        }
        try {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        } finally {
            in.close();
            out.close();
        }
    }
}
