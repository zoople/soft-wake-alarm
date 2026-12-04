package app.softwake;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONObject;

public class AlarmReceiver extends BroadcastReceiver {
    static final String CHANNEL = "softwake_wake";
    static final int NOTIF_ID = 1;

    @Override
    public void onReceive(Context c, Intent intent) {
        long t = intent.getLongExtra("t", 0);
        JSONObject entry = null;
        try {
            JSONArray arr = Scheduler.load(c);
            JSONArray rest = new JSONArray();
            for (int k = 0; k < arr.length(); k++) {
                JSONObject o = arr.getJSONObject(k);
                if (entry == null && o.getLong("t") == t) entry = o;
                else rest.put(o);
            }
            Scheduler.saveArray(c, rest);
        } catch (Exception ignored) {
        }
        Scheduler.arm(c); // chain the next alarm before doing anything else
        if (entry == null) return;

        Intent wake = new Intent(c, WakeActivity.class);
        wake.putExtra("launch", entry.toString());
        wake.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Wake-up",
                NotificationManager.IMPORTANCE_HIGH);
        ch.setSound(null, null);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);

        PendingIntent pi = PendingIntent.getActivity(c, 3, wake,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_launcher)
                .setContentTitle("Soft Wake")
                .setContentText("Waking up gently")
                .setCategory(Notification.CATEGORY_ALARM)
                .setOngoing(true)
                .setContentIntent(pi)
                .setFullScreenIntent(pi, true)
                .build();
        try {
            nm.notify(NOTIF_ID, n);
        } catch (Exception ignored) {
        }
        try {
            c.startActivity(wake); // works when the alarm-clock exemption applies
        } catch (Exception ignored) {
        }
    }
}
