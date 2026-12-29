package com.kkakkabatalk.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.net.Uri;
import android.service.notification.StatusBarNotification;
import java.util.Calendar;

/** 휴대폰 알림. 웹이 부탁한 것(MainActivity)과 앱을 닫은 동안 온 것(Push)이 함께 쓴다 */
final class Notes {
    private static final long TWICE = 20_000; // 같은 글을 웹과 서버가 함께 알릴 수 있는 사이

    static void channels(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        String now = messages(c);
        int level = NotificationManager.IMPORTANCE_HIGH;
        for (NotificationChannel x : m.getNotificationChannels()) { // 채널의 소리와 진동은 만든 뒤 바꿀 수 없어, 설정이 바뀌면 새 채널로 갈아 끼운다
            if (x.getId().startsWith("msg") && !x.getId().equals(now)) { level = x.getImportance(); m.deleteNotificationChannel(x.getId()); } // 휴대폰 설정에서 끄거나 낮춘 것은 이어 간다
            if (x.getId().equals("talk")) m.deleteNotificationChannel("talk"); // 1.0 시험판의 옛 채널
        }
        NotificationChannel msg = new NotificationChannel(now, "새 메시지", level);
        int sound = now.contains("-both") ? R.raw.kkakkaba_notice_voice : now.contains("-notice") ? R.raw.kkakkaba_notice : now.contains("-voice") ? R.raw.kkakkaba_voice : 0;
        if (sound != 0) msg.setSound(Uri.parse("android.resource://" + c.getPackageName() + "/" + sound),
            new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        buzz(msg, now.endsWith("buzz"));
        m.createNotificationChannel(msg);
        NotificationChannel other = new NotificationChannel("other", "전화와 그 밖의 알림", NotificationManager.IMPORTANCE_HIGH);
        buzz(other, true);
        m.createNotificationChannel(other);
        m.createNotificationChannel(new NotificationChannel("still", "방해 금지 시간의 메시지", NotificationManager.IMPORTANCE_LOW));
    }
    private static void buzz(NotificationChannel x, boolean on) { if (on) x.setVibrationPattern(new long[] {0, 200, 100, 200}); x.enableVibration(on); }
    /** 앱 설정의 '새 메시지 소리'와 '새 메시지 진동'. 앱을 닫은 동안에는 웹에 물을 수 없어 적어 둔다 */
    static void alert(Context c, boolean voice, String ring, boolean buzz) { set(c).edit().putBoolean("voice", voice).putString("ring", ring.equals("notice") || ring.equals("voice") ? ring : "both").putBoolean("buzz", buzz).apply(); channels(c); }
    private static String messages(Context c) { SharedPreferences q = set(c); return "msg" + (q.getBoolean("voice", true) ? "-" + q.getString("ring", "both") : "") + (q.getBoolean("buzz", true) ? "-buzz" : ""); }
    /** 대화방 번호(!로 시작)와 소리 시험만 메시지로 울린다 */
    private static boolean message(String tag) { return tag.startsWith("!") || tag.equals("talk") || tag.equals("kkb-test"); }
    /** 방금 알린 방인가 */
    static boolean justNow(Context c, String tag) {
        for (StatusBarNotification n : c.getSystemService(NotificationManager.class).getActiveNotifications())
            if (tag.equals(n.getTag()) && System.currentTimeMillis() - n.getPostTime() < TWICE) return true;
        return false;
    }
    /** 같은 방(tag)의 알림은 하나로 바꿔 끼운다. to는 눌렀을 때 열 화면(#/…) */
    static void show(Context c, String tag, String title, String body, String to, boolean still) {
        channels(c);
        Intent open = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP).putExtra("tag", tag);
        if (to.startsWith("#/")) open.setData(Uri.parse(BuildConfig.SITE + "/" + to)); // 앱이 꺼진 뒤에 눌러도 그 대화방을 연다
        PendingIntent go = PendingIntent.getActivity(c, tag.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        c.getSystemService(NotificationManager.class).notify(tag, 1, new Notification.Builder(c, still ? "still" : message(tag) ? messages(c) : "other").setSmallIcon(android.R.drawable.stat_notify_chat)
            .setContentTitle(title).setContentText(body).setContentIntent(go).setAutoCancel(true).setOnlyAlertOnce(justNow(c, tag)).build());
    }

    /* 방해 금지 시간. 앱을 닫은 동안에는 웹이 알려 줄 수 없어 앱이 적어 둔다 */
    private static SharedPreferences set(Context c) { return c.getSharedPreferences("quiet", Context.MODE_PRIVATE); }
    static void quiet(Context c, boolean on, int from, int to) { set(c).edit().putBoolean("on", on).putInt("from", from).putInt("to", to).apply(); }
    static boolean still(Context c) {
        SharedPreferences q = set(c);
        Calendar t = Calendar.getInstance();
        return q.getBoolean("on", false) && within(t.get(Calendar.HOUR_OF_DAY) * 60 + t.get(Calendar.MINUTE), q.getInt("from", 0), q.getInt("to", 0));
    }
    /** 자정을 넘는 시간도 센다 (웹의 quietNow와 같은 셈) */
    static boolean within(int now, int from, int to) { return from < to ? now >= from && now < to : from > to && (now >= from || now < to); }
    private Notes() { }
}
