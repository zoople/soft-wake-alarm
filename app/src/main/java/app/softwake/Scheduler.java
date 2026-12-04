package app.softwake;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Holds the upcoming wake schedule (pushed by the JS core) and arms the single
 * next AlarmManager alarm. Entry: {"t":fireMs,"start":wakeStartMs,"end":alarmMs,"hard":bool,"id":".."}
 */
final class Scheduler {
    private static final String PREFS = "softwake";
    private static final String KEY = "schedule";

    private Scheduler() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static JSONArray load(Context c) {
        try {
            return new JSONArray(prefs(c).getString(KEY, "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    static void save(Context c, String json) {
        try {
            new JSONArray(json); // validate
        } catch (Exception e) {
            return;
        }
        prefs(c).edit().putString(KEY, json).apply();
        arm(c);
    }

    static void saveArray(Context c, JSONArray arr) {
        prefs(c).edit().putString(KEY, arr.toString()).apply();
    }

    private static PendingIntent firePending(Context c, long entryT) {
        Intent i = new Intent(c, AlarmReceiver.class);
        i.putExtra("t", entryT);
        return PendingIntent.getBroadcast(c, 1, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Arms the earliest entry that has not fully expired. */
    static void arm(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        long now = System.currentTimeMillis();
        JSONObject best = null;
        try {
            JSONArray arr = load(c);
            for (int k = 0; k < arr.length(); k++) {
                JSONObject o = arr.getJSONObject(k);
                if (o.getLong("end") < now) continue;
                if (best == null || o.getLong("t") < best.getLong("t")) best = o;
            }
        } catch (Exception e) {
            best = null;
        }
        if (best == null) {
            am.cancel(firePending(c, 0));
            return;
        }
        try {
            long entryT = best.getLong("t");
            long fireAt = Math.max(entryT, now + 1500);
            PendingIntent pi = firePending(c, entryT);
            Intent show = new Intent(c, MainActivity.class);
            PendingIntent showPi = PendingIntent.getActivity(c, 2, show,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            boolean canExact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
            if (canExact) {
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(fireAt, showPi), pi);
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, fireAt, pi);
            }
        } catch (Exception ignored) {
        }
    }
}
