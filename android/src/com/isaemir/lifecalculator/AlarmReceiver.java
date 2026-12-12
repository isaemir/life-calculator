package com.isaemir.lifecalculator;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Hatırlatma zamanı geldi */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Reminders.fire(context);
    }
}
