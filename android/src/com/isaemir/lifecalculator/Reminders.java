package com.isaemir.lifecalculator;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Iterator;

/**
 * Hatırlatmalar: sayfanın gönderdiği listeyi telefonda saklar, sıradaki için alarm kurar,
 * zamanı gelince bildirim gösterir. Uygulama kapalıyken ve telefon yeniden başlayınca da çalışır.
 */
final class Reminders {
    static final String PREFS = "lc-hatirlatma";
    static final String CHANNEL = "hatirlatmalar";
    static final long HOUR = 3600000L;
    static final long KEEP_FIRED = 3 * 24 * HOUR;

    private Reminders() {
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Sayfadan gelen liste: [{id, at, title, body, tab}] */
    static synchronized void save(Context c, String json) {
        try {
            new JSONArray(json == null ? "[]" : json);
        } catch (JSONException e) {
            return;
        }
        prefs(c).edit().putString("list", json == null ? "[]" : json).apply();
        scheduleNext(c);
    }

    static JSONArray list(Context c) {
        try {
            return new JSONArray(prefs(c).getString("list", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    static JSONObject fired(Context c) {
        try {
            return new JSONObject(prefs(c).getString("fired", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    static PendingIntent alarmIntent(Context c) {
        Intent i = new Intent(c, AlarmReceiver.class);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Henüz bildirilmemiş en yakın hatırlatma için tek bir alarm kurar */
    static synchronized void scheduleNext(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = alarmIntent(c);
        long now = System.currentTimeMillis();
        JSONArray l = list(c);
        JSONObject f = fired(c);
        long next = 0;
        for (int i = 0; i < l.length(); i++) {
            JSONObject r = l.optJSONObject(i);
            if (r == null) continue;
            String id = r.optString("id", "");
            long at = r.optLong("at", 0);
            if (id.length() == 0 || at <= 0 || f.has(id) || now - at > HOUR) continue;
            if (next == 0 || at < next) next = at;
        }
        if (next == 0) {
            am.cancel(pi);
            return;
        }
        if (next < now + 1000) next = now + 1000;
        try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
            }
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
        }
    }

    /** Alarm çaldı (ya da telefon açıldı): zamanı gelenleri bildirir, sıradakini kurar */
    static synchronized void fire(Context c) {
        long now = System.currentTimeMillis();
        JSONArray l = list(c);
        JSONObject f = fired(c);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        ensureChannel(nm);
        for (int i = 0; i < l.length(); i++) {
            JSONObject r = l.optJSONObject(i);
            if (r == null) continue;
            String id = r.optString("id", "");
            long at = r.optLong("at", 0);
            if (id.length() == 0 || f.has(id) || at > now + 1500 || now - at > HOUR) continue;
            try {
                f.put(id, at);
            } catch (JSONException e) {
                continue;
            }
            if (nm != null) nm.notify(id.hashCode(), build(c, r));
        }
        JSONObject keep = new JSONObject();
        Iterator<String> it = f.keys();
        while (it.hasNext()) {
            String k = it.next();
            long at = f.optLong(k, 0);
            if (now - at < KEEP_FIRED) {
                try {
                    keep.put(k, at);
                } catch (JSONException e) {
                    // atla
                }
            }
        }
        prefs(c).edit().putString("fired", keep.toString()).apply();
        scheduleNext(c);
    }

    static void ensureChannel(NotificationManager nm) {
        if (nm == null || Build.VERSION.SDK_INT < 26) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Hatırlatmalar", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Yapılacaklar, ödemeler, dersler, araç ve önemli günler");
        nm.createNotificationChannel(ch);
    }

    static int smallIcon(Context c) {
        int id = c.getResources().getIdentifier("ic_stat_lc", "drawable", c.getPackageName());
        return id != 0 ? id : android.R.drawable.ic_popup_reminder;
    }

    static String safeTab(String tab) {
        return tab != null && tab.matches("[a-z]{1,20}") ? tab : null;
    }

    @SuppressWarnings("deprecation")
    static Notification build(Context c, JSONObject r) {
        String id = r.optString("id", "");
        String title = r.optString("title", "Life Calculator");
        String body = r.optString("body", "");
        Intent open = new Intent(c, MainActivity.class);
        String tab = safeTab(r.optString("tab", ""));
        if (tab != null) open.putExtra("tab", tab);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, id.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        b.setSmallIcon(smallIcon(c));
        b.setContentTitle(title);
        b.setContentText(body);
        b.setStyle(new Notification.BigTextStyle().bigText(body));
        b.setContentIntent(tap);
        b.setAutoCancel(true);
        b.setShowWhen(true);
        b.setWhen(r.optLong("at", System.currentTimeMillis()));
        b.setColor(0xFFC9A227);
        b.setCategory(Notification.CATEGORY_REMINDER);
        if (Build.VERSION.SDK_INT < 26) {
            b.setPriority(Notification.PRIORITY_HIGH);
            b.setDefaults(Notification.DEFAULT_ALL);
        }
        return b.build();
    }
}
