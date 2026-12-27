package com.kkakkabatalk.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.widget.ProgressBar;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.DigestOutputStream;
import java.security.MessageDigest;
import java.util.Set;
import org.json.JSONObject;

/**
 * 새 버전을 찾아 묻고, 받아서 확인한 뒤 안드로이드 설치 창을 연다.
 * 받는 곳은 우리 주소로 정해져 있고(파일이 주소를 정하지 못한다), 서명이 지금 앱과 다르면 버린다. 서버가 뚫려도 서명 열쇠 없이는 가짜 앱을 설치시킬 수 없다.
 */
class Updater {
    private static final long HOUR = 3_600_000, MAX = 200L << 20;
    private static long looked = -6 * HOUR; // 마지막으로 찾아본 때
    private final Activity at;
    private File ready; // 확인까지 끝났고 설치 허용만 기다리는 파일
    private boolean busy;

    Updater(Activity at) { this.at = at; }

    /** 화면이 보일 때마다 부른다. 여섯 시간에 한 번만 찾는다 */
    void look() {
        if (ready != null) { if (at.getPackageManager().canRequestPackageInstalls()) install(); return; }
        if (busy || SystemClock.elapsedRealtime() - looked < 6 * HOUR) return;
        busy = true;
        new Thread(() -> {
            try {
                ByteArrayOutputStream text = new ByteArrayOutputStream();
                get("version.json", 10_000, text);
                JSONObject v = new JSONObject(text.toString(StandardCharsets.UTF_8.name()));
                looked = SystemClock.elapsedRealtime();
                int code = v.getInt("versionCode");
                SharedPreferences p = at.getSharedPreferences("update", 0);
                boolean later = p.getInt("code", 0) == code && Math.abs(System.currentTimeMillis() - p.getLong("at", 0)) < 24 * HOUR;
                if (code > BuildConfig.VERSION_CODE && !later) ui(() -> ask(v, code));
            } catch (Exception e) { Log.i("KkbUpdate", "check: " + e); } // 인터넷이 없거나 아직 올린 버전이 없다. 다음에 다시
            finally { ui(() -> busy = false); }
        }).start();
    }
    private void ask(JSONObject v, int code) {
        String notes = v.optString("notes");
        new AlertDialog.Builder(at).setTitle("새 버전이 나왔어요")
            .setMessage(v.optString("versionName") + " 버전 · " + Math.max(1, v.optLong("size") >> 20) + "MB" + (notes.isEmpty() ? "" : "\n\n" + notes.substring(0, Math.min(500, notes.length()))))
            .setPositiveButton("업데이트", (d, n) -> download(v, code))
            .setNegativeButton("나중에", (d, n) -> at.getSharedPreferences("update", 0).edit().putInt("code", code).putLong("at", System.currentTimeMillis()).apply())
            .show();
    }
    private void download(JSONObject v, int code) {
        busy = true;
        ProgressBar bar = new ProgressBar(at);
        bar.setPadding(0, 48, 0, 48);
        AlertDialog wait = new AlertDialog.Builder(at).setTitle("새 버전을 받고 있어요").setView(bar).setCancelable(false).show();
        new Thread(() -> {
            File f = new File(at.getCacheDir(), "update.apk");
            String no = null;
            try {
                MessageDigest sha = MessageDigest.getInstance("SHA-256");
                long size = v.getLong("size");
                if (size > MAX) throw new IOException("too big");
                try (OutputStream out = new DigestOutputStream(new FileOutputStream(f), sha)) { get("kkakkabatalk-" + code + ".apk", size, out); }
                StringBuilder hex = new StringBuilder();
                for (byte b : sha.digest()) hex.append(String.format("%02x", b));
                if (f.length() != size || !hex.toString().equalsIgnoreCase(v.getString("sha256"))) no = "받은 파일이 원본과 달라 지웠어요. 잠시 뒤 다시 해 주세요";
                else if (!same(f, code)) no = "까까바톡이 만든 파일이 아니어서 지웠어요";
            } catch (Exception e) { Log.i("KkbUpdate", "download: " + e); no = "새 버전을 받지 못했어요. 인터넷을 확인해 주세요"; }
            if (no != null) { Log.i("KkbUpdate", "refused: " + no); f.delete(); }
            String why = no;
            ui(() -> {
                busy = false; wait.dismiss();
                if (why != null) { Toast.makeText(at, why, Toast.LENGTH_LONG).show(); return; }
                ready = f;
                if (at.getPackageManager().canRequestPackageInstalls()) install(); else allow();
            });
        }).start();
    }
    /** 우리 앱이고, 알려 준 새 버전이고, 지금 앱과 같은 열쇠로 서명했는가 */
    private boolean same(File f, int code) throws PackageManager.NameNotFoundException {
        PackageManager m = at.getPackageManager();
        int want = PackageManager.GET_SIGNING_CERTIFICATES | PackageManager.GET_SIGNATURES; // 뒤엣것도 있어야 파일의 서명을 읽는 기기가 있다
        PackageInfo now = m.getPackageInfo(at.getPackageName(), want), got = m.getPackageArchiveInfo(f.getPath(), want);
        return got != null && got.signingInfo != null && now.signingInfo != null && at.getPackageName().equals(got.packageName)
            && got.getLongVersionCode() == code && code > BuildConfig.VERSION_CODE
            && Set.of(now.signingInfo.getApkContentsSigners()).equals(Set.<Signature>of(got.signingInfo.getApkContentsSigners()));
    }
    private void allow() {
        new AlertDialog.Builder(at).setTitle("설치를 한 번 허용해 주세요")
            .setMessage("다음 화면에서 까까바톡의 '이 출처 허용'을 켜고 돌아오면 설치 창이 열려요. 받은 파일은 까까바톡 서명이 맞는지 확인했어요.")
            .setPositiveButton("설정 열기", (d, n) -> at.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + at.getPackageName()))))
            .setNegativeButton("나중에", (d, n) -> ready = null).setCancelable(false).show();
    }
    private void install() {
        File f = ready; ready = null; busy = true;
        new Thread(() -> {
            PackageInstaller box = at.getPackageManager().getPackageInstaller();
            int id = -1;
            try {
                PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                p.setAppPackageName(at.getPackageName());
                p.setSize(f.length());
                id = box.createSession(p);
                try (PackageInstaller.Session s = box.openSession(id)) {
                    try (InputStream in = new FileInputStream(f); OutputStream out = s.openWrite("app", 0, f.length())) { copy(in, out, f.length()); s.fsync(out); }
                    // 안드로이드가 결과를 채워 넣어야 해서 고칠 수 있는 것으로 만들고, 받을 곳을 우리 앱의 InstallResult로 못 박는다
                    s.commit(PendingIntent.getBroadcast(at, id, new Intent(at, InstallResult.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE).getIntentSender());
                }
            } catch (Exception e) {
                Log.i("KkbUpdate", "install: " + e);
                if (id != -1) try { box.abandonSession(id); } catch (RuntimeException gone) { /* 이미 닫혔다 */ }
                ui(() -> Toast.makeText(at, "설치 창을 열지 못했어요. 잠시 뒤 다시 해 주세요", Toast.LENGTH_LONG).show());
            } finally { f.delete(); ui(() -> busy = false); }
        }).start();
    }
    private void ui(Runnable r) { at.runOnUiThread(() -> { if (!at.isFinishing() && !at.isDestroyed()) r.run(); }); }

    /** 우리 주소의 /app/ 아래에서만 받는다. 다른 곳으로 넘기는 답은 따르지 않는다 */
    private static void get(String name, long max, OutputStream out) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(BuildConfig.SITE + "/app/" + name).openConnection();
        try {
            c.setInstanceFollowRedirects(false); c.setUseCaches(false); c.setConnectTimeout(15_000); c.setReadTimeout(30_000);
            if (c.getResponseCode() != 200) throw new IOException(name + " " + c.getResponseCode());
            try (InputStream in = c.getInputStream()) { copy(in, out, max); }
        } finally { c.disconnect(); }
    }
    private static void copy(InputStream in, OutputStream out, long max) throws IOException {
        byte[] b = new byte[65536]; long all = 0;
        for (int n; (n = in.read(b)) > 0; out.write(b, 0, n)) if ((all += n) > max) throw new IOException("longer than promised");
    }
}
