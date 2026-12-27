package com.kkakkabatalk.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.util.Log;
import android.widget.Toast;

/** 안드로이드가 알려 주는 설치 결과. 다른 앱은 부를 수 없다(exported=false) */
public class InstallResult extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent in) {
        int status = in.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        Log.i("KkbUpdate", "install status " + status);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) { // 안드로이드의 설치 확인 창
            Intent ask = in.getParcelableExtra(Intent.EXTRA_INTENT);
            if (ask != null) c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else if (status != PackageInstaller.STATUS_SUCCESS && status != PackageInstaller.STATUS_FAILURE_ABORTED)
            Toast.makeText(c, status == PackageInstaller.STATUS_FAILURE_STORAGE ? "저장 공간이 모자라 업데이트하지 못했어요" : "업데이트하지 못했어요. 지금 버전은 그대로 쓸 수 있어요", Toast.LENGTH_LONG).show();
    }
}
