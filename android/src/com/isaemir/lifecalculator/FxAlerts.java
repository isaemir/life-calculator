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

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

/**
 * Kur alarmı: sayfanın gönderdiği alarmları saklar, yaklaşık 15 dakikada bir Truncgil'den kurlara bakar,
 * seviyeye gelen alarmı bildirir ve "çaldı" olarak ayırır. Uygulama açılınca sayfa çalanları sorar.
 * Telefon uykudayken Android kontrolleri biraz geciktirebilir.
 */
final class FxAlerts {
    static final String PREFS = "lc-kur-alarm";
    static final String CHANNEL = "kur";
    static final String SOURCE = "https://finans.truncgil.com/v4/today.json";

    private FxAlerts() {
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Sayfadan gelen liste: [{id, code, side, op, v, text}] */
    static synchronized void save(Context c, String json) {
        String s = json == null ? "[]" : json;
        try {
            new JSONArray(s);
        } catch (JSONException e) {
            return;
        }
        prefs(c).edit().putString("list", s).apply();
        schedule(c);
    }

    static JSONArray list(Context c) {
        try {
            return new JSONArray(prefs(c).getString("list", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    static PendingIntent alarmIntent(Context c) {
        Intent i = new Intent(c, FxReceiver.class);
        return PendingIntent.getBroadcast(c, 7, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Alarm varsa tekrarlayan (pil dostu, yaklaşık) kontrol kurar; yoksa kaldırır */
    static synchronized void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = alarmIntent(c);
        if (list(c).length() == 0) {
            am.cancel(pi);
            return;
        }
        long every = AlarmManager.INTERVAL_FIFTEEN_MINUTES;
        am.setInexactRepeating(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + 60000L, every, pi);
    }

    /** Arka plan iş parçacığında çağrılır: kurları alır, alarmlara bakar */
    static void check(Context c) {
        JSONArray l = list(c);
        if (l.length() == 0) {
            schedule(c);
            return;
        }
        JSONObject src = fetch();
        if (src == null) return;
        long now = System.currentTimeMillis();
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        ensureChannel(nm);
        synchronized (FxAlerts.class) {
            JSONArray cur = list(c);   // bu arada sayfa yeni liste göndermiş olabilir
            JSONArray keep = new JSONArray();
            JSONObject fired = firedMap(c);
            for (int i = 0; i < cur.length(); i++) {
                JSONObject a = cur.optJSONObject(i);
                if (a == null) continue;
                String id = a.optString("id", "");
                double v = a.optDouble("v", 0);
                double r = rate(src, a.optString("code", ""), a.optString("side", "s"));
                boolean ge = !"le".equals(a.optString("op", "ge"));
                boolean hit = r > 0 && v > 0 && (ge ? r >= v : r <= v);
                if (!hit || id.length() == 0) {
                    keep.put(a);
                    continue;
                }
                try {
                    fired.put(id, now);
                } catch (JSONException e) {
                    // atla
                }
                if (nm != null) nm.notify(("kur-" + id).hashCode(), build(c, a, r));
            }
            prefs(c).edit().putString("list", keep.toString()).putString("fired", fired.toString()).apply();
            if (keep.length() == 0) schedule(c);
        }
    }

    static JSONObject firedMap(Context c) {
        try {
            return new JSONObject(prefs(c).getString("fired", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    /** Sayfa açılınca: çalanlar (kimlik → zaman); okununca silinir */
    static synchronized String takeFired(Context c) {
        String f = prefs(c).getString("fired", "{}");
        prefs(c).edit().remove("fired").apply();
        return f;
    }

    static JSONObject fetch() {
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(SOURCE).openConnection();
            con.setConnectTimeout(10000);
            con.setReadTimeout(10000);
            con.setRequestProperty("Accept", "application/json");
            con.setRequestProperty("User-Agent", "LifeCalculator-Android");
            if (con.getResponseCode() != 200) return null;
            InputStream in = con.getInputStream();
            return new JSONObject(MainActivity.readText(in, 2000000));
        } catch (Exception e) {
            return null;
        } finally {
            if (con != null) con.disconnect();
        }
    }

    /** Sayfadaki kod adıyla 1 birimin TL fiyatı (s: satış, b: alış) */
    static double rate(JSONObject src, String code, String side) {
        String key = "XAU".equals(code) ? "GRA" : "BTC".equals(code) ? "DBITCOIN" : code;
        JSONObject o = src.optJSONObject(key);
        if (o == null) return 0;
        double b = num(o.opt("Buying"));
        double s = num(o.opt("Selling"));
        if (s <= 0) s = b;
        if (b <= 0) b = s;
        double v = "b".equals(side) ? b : s;
        if ("JPY".equals(code) && v > 0 && v < 0.05) v *= 100;   // kaynak yeni 100 kat küçük veriyor
        return v;
    }

    static double num(Object x) {
        if (x instanceof Number) return ((Number) x).doubleValue();
        if (!(x instanceof String)) return 0;
        String s = ((String) x).trim();
        if (s.contains(",")) s = s.replace(".", "").replace(",", ".");
        try {
            return Double.parseDouble(s);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    static void ensureChannel(NotificationManager nm) {
        if (nm == null || Build.VERSION.SDK_INT < 26) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Kur alarmı", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Döviz ve altın kuru belirlediğin seviyeye gelince");
        nm.createNotificationChannel(ch);
    }

    @SuppressWarnings("deprecation")
    static Notification build(Context c, JSONObject a, double r) {
        String id = a.optString("id", "");
        String text = a.optString("text", "Kur alarmı");
        String body = text + " · şu an " + String.format(Locale.forLanguageTag("tr-TR"), r >= 1000 ? "%,.2f" : "%.4f", r) + " ₺";
        Intent open = new Intent(c, MainActivity.class);
        open.putExtra("tab", "doviz");
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, ("kur-" + id).hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        b.setSmallIcon(Reminders.smallIcon(c));
        b.setContentTitle("Kur alarmı");
        b.setContentText(body);
        b.setStyle(new Notification.BigTextStyle().bigText(body));
        b.setContentIntent(tap);
        b.setAutoCancel(true);
        b.setShowWhen(true);
        b.setColor(0xFFC9A227);
        b.setCategory(Notification.CATEGORY_ALARM);
        if (Build.VERSION.SDK_INT < 26) {
            b.setPriority(Notification.PRIORITY_HIGH);
            b.setDefaults(Notification.DEFAULT_ALL);
        }
        return b.build();
    }
}
