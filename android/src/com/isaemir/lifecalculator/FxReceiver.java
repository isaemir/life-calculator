package com.isaemir.lifecalculator;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Kur alarmı kontrolü (ağ işi olduğu için ayrı iş parçacığında) */
public class FxReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        final Context app = context.getApplicationContext();
        final PendingResult done = goAsync();
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    FxAlerts.check(app);
                } finally {
                    done.finish();
                }
            }
        }).start();
    }
}
