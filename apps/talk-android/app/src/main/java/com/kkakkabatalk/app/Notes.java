package com.kkakkabatalk.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.service.notification.StatusBarNotification;
import java.util.Calendar;

/** 휴대폰 알림. 웹이 부탁한 것(MainActivity)과 앱을 닫은 동안 온 것(Push)이 함께 쓴다 */
final class Notes {
    private static final long TWICE = 20_000; // 같은 글을 웹과 서버가 함께 알릴 수 있는 사이

    static void channels(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel("talk", "메시지와 전화", NotificationManager.IMPORTANCE_HIGH));
        m.createNotificationChannel(new NotificationChannel("still", "방해 금지 시간의 메시지", NotificationManager.IMPORTANCE_LOW));
    }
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
        c.getSystemService(NotificationManager.class).notify(tag, 1, new Notification.Builder(c, still ? "still" : "talk").setSmallIcon(android.R.drawable.stat_notify_chat)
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
