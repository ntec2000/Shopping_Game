package com.kkakkabatalk.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;
import org.unifiedpush.android.connector.FailedReason;
import org.unifiedpush.android.connector.PushService;
import org.unifiedpush.android.connector.data.PublicKeySet;
import org.unifiedpush.android.connector.data.PushEndpoint;
import org.unifiedpush.android.connector.data.PushMessage;

/**
 * 앱을 닫아도 오는 알림. 웹 브라우저와 같은 길(웹 푸시)로 받아서 서버(talk-api/push.php)는 그대로 쓰고, 우리 이름의 Firebase도 필요 없다.
 * 대화 내용과 보낸 사람은 오지 않는다. 어느 방인지와 안내 글만 잠겨서 오고(RFC 8291), 이 휴대폰만 연다. 눌렀을 때 가는 곳은 public/sw.js와 같다.
 */
public class Push extends PushService {
    static final String ME = "default";
    interface Done { void got(String url, String key, String auth); }
    static volatile Done waiting;
    private static final Map<String, String> PLACES = Map.of("mall", "#/mall/my", "login", "#/security", "news", "#/notices", "name", "#/talk");

    private static void done(String url, String key, String auth) { Done d = waiting; waiting = null; if (d != null) d.got(url, key, auth); }
    @Override public void onNewEndpoint(PushEndpoint e, String instance) {
        PublicKeySet k = e.getPubKeySet();
        if (k == null) { done(null, null, null); return; }
        boolean asked = waiting != null, same = known(this).getInt("url", 0) == e.getUrl().hashCode();
        known(this).edit().putInt("url", e.getUrl().hashCode()).apply();
        if (asked) done(e.getUrl(), k.getPubKey(), k.getAuth()); else if (!same) moved();
    }
    /** 묻지 않았는데 주소가 바뀌었다. 서버에 알리려면 로그인이 필요하므로 살아 있는 화면에 맡긴다. 보고 있지 않으면 한 번 열어 달라고 알리고, 다시 등록되면 웹이 지운다(push.ts) */
    private void moved() {
        Runnable tell = MainActivity.renew;
        if (tell != null) tell.run();
        if (!MainActivity.shown) Notes.show(this, "push-new", "까까바톡", "새 메시지 알림을 이어서 받으려면 한 번 열어 주세요.", "#/talk", tell != null || Notes.still(this)); // 화면이 살아 있으면 곧 지워지므로 소리 없이
    }
    private static SharedPreferences known(Context c) { return c.getSharedPreferences("push", MODE_PRIVATE); }
    /** 알림을 껐다. 다시 켜면 처음부터 */
    static void forget(Context c) { known(c).edit().clear().apply(); }
    @Override public void onRegistrationFailed(FailedReason why, String instance) { done(null, null, null); }
    @Override public void onUnregistered(String instance) { }
    @Override public void onMessage(PushMessage m, String instance) {
        if (!m.getDecrypted() || MainActivity.shown) return; // 우리 서버가 잠근 것이 아니면 버리고, 보고 있으면 화면이 직접 알린다
        JSONObject d;
        try { d = new JSONObject(new String(m.getContent(), StandardCharsets.UTF_8)); } catch (JSONException e) { return; }
        String room = d.optString("r"), text = d.optString("t"), tag = room.isEmpty() ? "talk" : room;
        String to = PLACES.containsKey(room) ? PLACES.get(room) : room.startsWith("!") ? "#/talk/r/" + android.net.Uri.encode(room) : "#/talk";
        if (Notes.justNow(this, tag)) return; // 뒤에 살아 있던 화면이 먼저 알렸다
        Notes.show(this, tag, "까까바톡", text.isEmpty() ? "새 메시지가 도착했어요." : text, to, Notes.still(this));
    }
}
