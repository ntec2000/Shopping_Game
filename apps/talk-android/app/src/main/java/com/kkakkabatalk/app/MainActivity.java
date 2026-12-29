package com.kkakkabatalk.app;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.ContactsContract.CommonDataKinds.Phone;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.unifiedpush.android.connector.UnifiedPush;

/** 까까바톡 웹 화면을 담고, 웹이 못 하는 일(연락처 읽기, 파일 저장)만 우리 주소의 화면에 KkbApp으로 열어 준다. 약속: apps/game-web/src/ui/app-shell.ts */
public class MainActivity extends Activity {
    private static final int FILE = 1;
    private final Uri site = Uri.parse(BuildConfig.SITE);
    private final Map<Integer, Runnable> asked = new HashMap<>();
    private final Map<String, Runnable> taps = new HashMap<>(); // 알림을 눌렀을 때 할 일
    private int askNo = 10;
    static volatile boolean shown; // 화면에 보이는 중이면 Push가 알리지 않는다
    static volatile Runnable renew; // 살아 있는 화면에 알림 주소가 바뀌었다고 알리기 (Push)
    private WebView web;
    private final Runnable tellWeb = () -> runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript("dispatchEvent(new Event('kkb-push-new'))", null); });
    private Updater updater;
    private ValueCallback<Uri[]> picking;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        updater = new Updater(this);
        web = new WebView(this);
        FrameLayout box = new FrameLayout(this);
        box.addView(web);
        box.setOnApplyWindowInsetsListener((v, in) -> { // 상태 표시줄과 키보드에 가리지 않게
            if (Build.VERSION.SDK_INT < 30) { v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom()); return in.consumeSystemWindowInsets(); } // 안드로이드 10
            Insets x = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(x.left, x.top, x.right, x.bottom);
            return WindowInsets.CONSUMED;
        });
        setContentView(box);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // 받은 통화의 소리
        s.setBuiltInZoomControls(true); s.setDisplayZoomControls(false); // 두 손가락 확대는 되고, 확대 단추는 보이지 않게
        web.setVerticalScrollBarEnabled(false); web.setHorizontalScrollBarEnabled(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Asks());
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))
            WebViewCompat.addWebMessageListener(web, "KkbApp", Set.of(BuildConfig.SITE), (v, m, origin, main, reply) -> { if (main && m.getData() != null) answer(m.getData(), reply); });
        Notes.channels(this);
        renew = tellWeb;
        if (state == null || web.restoreState(state) == null) web.loadUrl(ours(getIntent().getData()) ? getIntent().getDataString() : BuildConfig.SITE + "/");
    }
    /** 앱이 떠 있을 때 초대 링크나 알림을 눌렀다 */
    @Override protected void onNewIntent(Intent in) {
        super.onNewIntent(in);
        Runnable tap = taps.remove(String.valueOf(in.getStringExtra("tag")));
        if (tap != null) tap.run(); else if (ours(in.getData())) web.loadUrl(in.getDataString());
    }
    @Override protected void onStart() { super.onStart(); shown = true; updater.look(); }
    @Override protected void onStop() { super.onStop(); shown = false; }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onDestroy() { if (renew == tellWeb) renew = null; walk(false); web.destroy(); super.onDestroy(); }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else moveTaskToBack(true); }

    /* 웹이 부탁한 일 */
    private void answer(String text, JavaScriptReplyProxy reply) {
        try {
            JSONObject q = new JSONObject(text), a = new JSONObject().put("id", q.getInt("id"));
            switch (q.optString("do")) {
                case "contacts" -> {
                    Runnable read = () -> {
                        if (!has(Manifest.permission.READ_CONTACTS)) { send(reply, a, "denied", true); return; }
                        new Thread(() -> { try { send(reply, a, "contacts", contacts()); } catch (Exception e) { send(reply, a, "denied", true); } }).start();
                    };
                    if (q.optBoolean("ask")) need(read, Manifest.permission.READ_CONTACTS); else read.run();
                }
                case "note-ok" -> {
                    Runnable say = () -> send(reply, a, "ok", getSystemService(NotificationManager.class).areNotificationsEnabled());
                    if (q.optBoolean("ask") && Build.VERSION.SDK_INT >= 33) need(say, Manifest.permission.POST_NOTIFICATIONS); else say.run();
                }
                case "note" -> note(q, () -> send(reply, a, "tap", true));
                case "note-off" -> { taps.remove(q.optString("tag")); getSystemService(NotificationManager.class).cancel(q.optString("tag"), 1); send(reply, a, "ok", true); }
                case "push" -> push(q.optString("key"), a, reply);
                case "push-off" -> { Push.forget(this); UnifiedPush.unregister(this, Push.ME); send(reply, a, "ok", true); }
                case "quiet" -> { Notes.quiet(this, q.optBoolean("on"), q.optInt("from"), q.optInt("to")); send(reply, a, "ok", true); }
                case "alert" -> { Notes.alert(this, q.optBoolean("voice", true), q.optString("ring"), q.optBoolean("buzz", true)); send(reply, a, "ok", true); }
                case "sso" -> send(reply, a, "ok", sso(Uri.parse(q.optString("url"))));
                case "steps" -> {
                    Runnable read = () -> { if (q.optBoolean("ask")) walk(true); steps(n -> send(reply, a, n == null ? "denied" : "steps", n == null ? true : n)); };
                    if (q.optBoolean("ask")) need(read, Manifest.permission.ACTIVITY_RECOGNITION); else read.run();
                }
                case "steps-off" -> { walk(false); send(reply, a, "ok", true); }
                case "secure" -> { // 회원 신상을 보는 동안 화면 캡처와 녹화를 막는다
                    if (q.optBoolean("on")) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                    send(reply, a, "ok", true);
                }
                case "save" -> new Thread(() -> send(reply, a, "ok", save(q))).start();
                default -> send(reply, a, "ok", false);
            }
        } catch (JSONException e) { /* 우리 화면이 보낸 모양이 아니면 버린다 */ }
    }
    private void send(JavaScriptReplyProxy reply, JSONObject a, String key, Object value) {
        try { a.put(key, value); } catch (JSONException e) { return; }
        runOnUiThread(() -> { if (!isDestroyed()) reply.postMessage(a.toString()); });
    }
    private void note(JSONObject q, Runnable tap) {
        String tag = q.optString("tag", "kkb");
        taps.put(tag, tap);
        Notes.show(this, tag, q.optString("title"), q.optString("body"), q.optString("to"), false);
    }
    /** 앱을 닫아도 오는 알림을 받을 주소를 만들어 웹에 준다. 구글 서비스가 없거나 20초 안에 답이 없으면 ok: false */
    private void push(String key, JSONObject a, JavaScriptReplyProxy reply) {
        Handler h = new Handler(Looper.getMainLooper());
        Push.Done[] me = new Push.Done[1];
        Runnable late = () -> { if (Push.waiting == me[0]) { Push.waiting = null; send(reply, a, "ok", false); } };
        me[0] = (url, pub, auth) -> {
            h.removeCallbacks(late);
            if (url == null) { send(reply, a, "ok", false); return; }
            try { a.put("endpoint", url).put("key", pub).put("auth", auth); } catch (JSONException e) { return; }
            send(reply, a, "ok", true);
        };
        Push.waiting = me[0];
        h.postDelayed(late, 20_000);
        try { UnifiedPush.saveDistributor(this, getPackageName()); UnifiedPush.register(this, Push.ME, null, key); } // 다른 회사의 중계 앱이 깔려 있어도 우리 앱 안의 것만 쓴다
        catch (Exception e) { h.removeCallbacks(late); late.run(); }
    }
    /** 구글은 앱 안 화면의 로그인을 막는다. 휴대폰의 브라우저를 우리 앱 위에 열고, 끝나면 우리 주소로 돌아온다.
     *  돌아오는 주소를 우리 앱만 받는다고 안드로이드가 확인한 때에만 연다: 아니면 로그인 답이 다른 앱이나 브라우저로 갈 수 있다 */
    private boolean sso(Uri u) {
        if (!ours(u) || !String.valueOf(u.getPath()).startsWith("/_matrix/client/v3/login/sso/redirect/")) return false;
        if (!getPackageName().equals(opens(site.buildUpon().path("/").build()))) return false;
        String browser = opens(Uri.parse("https://example.com/"));
        Bundle tab = new Bundle();
        tab.putBinder("android.support.customtabs.extra.SESSION", null); // 이 이름이 있으면 브라우저가 우리 앱 위에 작은 창으로 연다
        Intent in = new Intent(Intent.ACTION_VIEW, u).putExtras(tab).setPackage(browser == null || "android".equals(browser) ? "com.android.chrome" : browser);
        try { startActivity(in); return true; } catch (ActivityNotFoundException e) { return false; }
    }
    /** 이 주소를 묻지 않고 여는 앱 */
    private String opens(Uri u) {
        ResolveInfo r = getPackageManager().resolveActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE), PackageManager.MATCH_DEFAULT_ONLY);
        return r == null ? null : r.activityInfo.packageName;
    }
    /** 걷는 동안 켜 두는 걸음 센서. 이 센서는 켜져 있을 때만 세므로, 화면이 꺼져 웹이 묻지 못해도 켜 둔다 */
    private final SensorEventListener walking = new SensorEventListener() {
        @Override public void onSensorChanged(SensorEvent e) { }
        @Override public void onAccuracyChanged(Sensor x, int n) { }
    };
    private void walk(boolean on) {
        SensorManager m = getSystemService(SensorManager.class);
        m.unregisterListener(walking);
        Sensor s = m.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (on && s != null && has(Manifest.permission.ACTIVITY_RECOGNITION)) m.registerListener(walking, s, SensorManager.SENSOR_DELAY_NORMAL);
    }
    private interface Steps { void got(Integer n); }
    /** 휴대폰을 켠 뒤로 걸은 수. 센서가 없거나 허락이 없거나 3초 안에 답이 없으면 null */
    private void steps(Steps done) {
        SensorManager m = getSystemService(SensorManager.class);
        Sensor s = m.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (s == null || !has(Manifest.permission.ACTIVITY_RECOGNITION)) { done.got(null); return; }
        Handler h = new Handler(Looper.getMainLooper());
        SensorEventListener[] me = new SensorEventListener[1];
        Runnable late = () -> { m.unregisterListener(me[0]); done.got(null); };
        me[0] = new SensorEventListener() {
            @Override public void onSensorChanged(SensorEvent e) { m.unregisterListener(this); h.removeCallbacks(late); done.got((int) e.values[0]); }
            @Override public void onAccuracyChanged(Sensor x, int n) { }
        };
        if (!m.registerListener(me[0], s, SensorManager.SENSOR_DELAY_UI, h)) { done.got(null); return; }
        h.postDelayed(late, 3000);
    }
    private JSONArray contacts() throws JSONException {
        Map<Long, JSONObject> people = new LinkedHashMap<>();
        try (Cursor c = getContentResolver().query(Phone.CONTENT_URI, new String[] {Phone.CONTACT_ID, Phone.DISPLAY_NAME, Phone.NUMBER}, null, null, null)) {
            while (c != null && c.moveToNext()) {
                JSONObject p = people.get(c.getLong(0));
                if (p == null) { p = new JSONObject().put("name", c.getString(1)).put("phones", new JSONArray()); people.put(c.getLong(0), p); }
                p.getJSONArray("phones").put(c.getString(2));
            }
        }
        return new JSONArray(people.values());
    }
    private boolean save(JSONObject q) {
        ContentValues v = new ContentValues();
        v.put(MediaStore.Downloads.DISPLAY_NAME, q.optString("name", "kkakkabatalk"));
        v.put(MediaStore.Downloads.MIME_TYPE, q.optString("type", "application/octet-stream"));
        Uri at = null;
        try {
            byte[] data = Base64.decode(q.getString("data"), Base64.DEFAULT);
            at = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            try (OutputStream out = getContentResolver().openOutputStream(at)) { out.write(data); }
            return true;
        } catch (Exception e) { if (at != null) getContentResolver().delete(at, null, null); return false; }
    }

    /* 권한 */
    private boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }
    /** 없는 권한을 묻고, 답이 무엇이든 이어서 한다 */
    private void need(Runnable then, String... list) {
        List<String> no = new ArrayList<>();
        for (String p : list) if (!has(p)) no.add(p);
        if (no.isEmpty()) { then.run(); return; }
        asked.put(++askNo, then);
        requestPermissions(no.toArray(new String[0]), askNo);
    }
    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) { Runnable x = asked.remove(code); if (x != null) x.run(); }
    private boolean ours(Uri u) { return u != null && site.getScheme().equals(u.getScheme()) && site.getAuthority().equals(u.getAuthority()); }

    private class Pages extends WebViewClient {
        @Override public void onPageStarted(WebView v, String url, Bitmap icon) { walk(false); taps.clear(); } // 화면을 새로 열면 걷던 것도, 앞 화면이 기다리던 알림 답도 끝난다
        /** 우리 주소와 카카오·네이버 로그인만 안에서 열고, 나머지는 휴대폰의 다른 앱으로 */
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl(); String host = u.getHost();
            if (ours(u) || "https".equals(u.getScheme()) && ("kauth.kakao.com".equals(host) || "accounts.kakao.com".equals(host) || "nid.naver.com".equals(host))) return false;
            if (Set.of("https", "http", "sms", "tel", "mailto", "geo").contains(String.valueOf(u.getScheme()))) {
                try { startActivity(new Intent("tel".equals(u.getScheme()) ? Intent.ACTION_DIAL : "sms".equals(u.getScheme()) || "mailto".equals(u.getScheme()) ? Intent.ACTION_SENDTO : Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* 열 앱이 없다 */ }
            }
            return true;
        }
    }
    private class Asks extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
            if (picking != null) picking.onReceiveValue(null);
            picking = done;
            try { startActivityForResult(p.createIntent().putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE), FILE); return true; }
            catch (ActivityNotFoundException e) { picking = null; return false; }
        }
        @Override public void onPermissionRequest(PermissionRequest r) {
            if (!ours(r.getOrigin())) { r.deny(); return; }
            Map<String, String> want = Map.of(PermissionRequest.RESOURCE_VIDEO_CAPTURE, Manifest.permission.CAMERA, PermissionRequest.RESOURCE_AUDIO_CAPTURE, Manifest.permission.RECORD_AUDIO);
            List<String> perms = new ArrayList<>();
            for (String x : r.getResources()) if (want.containsKey(x)) perms.add(want.get(x));
            need(() -> {
                List<String> ok = new ArrayList<>();
                for (String x : r.getResources()) if (want.containsKey(x) && has(want.get(x))) ok.add(x);
                if (ok.isEmpty()) r.deny(); else r.grant(ok.toArray(new String[0]));
            }, perms.toArray(new String[0]));
        }
        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback done) {
            if (!ours(Uri.parse(origin))) { done.invoke(origin, false, false); return; }
            need(() -> done.invoke(origin, has(Manifest.permission.ACCESS_COARSE_LOCATION), false), Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION);
        }
    }
    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != FILE || picking == null) return;
        Uri[] got = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) { got = new Uri[data.getClipData().getItemCount()]; for (int i = 0; i < got.length; i++) got[i] = data.getClipData().getItemAt(i).getUri(); }
            else if (data.getData() != null) got = new Uri[] {data.getData()};
        }
        picking.onReceiveValue(got); picking = null;
    }
}
