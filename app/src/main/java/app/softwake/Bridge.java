package app.softwake;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

/** Hardware bridge exposed to the JS core as window.Native. */
public class Bridge {
    private final Activity act;
    private int savedVolume = -1;
    private volatile float lastBrightness = -1f;

    Bridge(Activity a) {
        act = a;
    }

    @JavascriptInterface
    public boolean isNative() {
        return true;
    }

    @JavascriptInterface
    public void setSchedule(String json) {
        Scheduler.save(act, json);
    }

    @JavascriptInterface
    public String launch() {
        String s = act.getIntent().getStringExtra("launch");
        return s == null ? "" : s;
    }

    @JavascriptInterface
    public void setBrightness(final float f) {
        lastBrightness = f;
        act.runOnUiThread(new Runnable() {
            public void run() {
                WindowManager.LayoutParams lp = act.getWindow().getAttributes();
                lp.screenBrightness = Math.max(0.01f, Math.min(1f, f));
                act.getWindow().setAttributes(lp);
            }
        });
    }

    @JavascriptInterface
    public void maxVolume() {
        AudioManager am = (AudioManager) act.getSystemService(Context.AUDIO_SERVICE);
        if (savedVolume < 0) savedVolume = am.getStreamVolume(AudioManager.STREAM_MUSIC);
        am.setStreamVolume(AudioManager.STREAM_MUSIC,
                am.getStreamMaxVolume(AudioManager.STREAM_MUSIC), 0);
    }

    /** The OS can drop a window brightness override when the screen is switched, locked or unlocked. Put it back at once. */
    void reapplyBrightness() {
        final float f = lastBrightness;
        if (f < 0) return;
        act.runOnUiThread(new Runnable() {
            public void run() {
                WindowManager.LayoutParams lp = act.getWindow().getAttributes();
                lp.screenBrightness = Math.max(0.01f, Math.min(1f, f));
                act.getWindow().setAttributes(lp);
            }
        });
    }

    void restoreVolume() {
        if (savedVolume < 0) return;
        AudioManager am = (AudioManager) act.getSystemService(Context.AUDIO_SERVICE);
        am.setStreamVolume(AudioManager.STREAM_MUSIC, savedVolume, 0);
        savedVolume = -1;
    }

    @JavascriptInterface
    public void finish() {
        restoreVolume();
        act.runOnUiThread(new Runnable() {
            public void run() {
                NotificationManager nm =
                        (NotificationManager) act.getSystemService(Context.NOTIFICATION_SERVICE);
                nm.cancel(AlarmReceiver.NOTIF_ID);
                act.finishAndRemoveTask();
            }
        });
    }

    /** Opens the wake screen now (used by the "Test wake" button). */
    @JavascriptInterface
    public void launchWake(long start, long end, boolean hard) {
        try {
            JSONObject o = new JSONObject();
            o.put("t", start);
            o.put("start", start);
            o.put("end", end);
            o.put("hard", hard);
            o.put("id", "test");
            Intent i = new Intent(act, WakeActivity.class);
            i.putExtra("launch", o.toString());
            act.startActivity(i);
        } catch (Exception ignored) {
        }
    }

    @JavascriptInterface
    public String permStatus() {
        try {
            JSONObject o = new JSONObject();
            NotificationManager nm =
                    (NotificationManager) act.getSystemService(Context.NOTIFICATION_SERVICE);
            AlarmManager am = (AlarmManager) act.getSystemService(Context.ALARM_SERVICE);
            PowerManager pm = (PowerManager) act.getSystemService(Context.POWER_SERVICE);
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("notifications", nm.areNotificationsEnabled());
            o.put("exact", Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms());
            o.put("fullScreen", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent());
            o.put("battery", pm.isIgnoringBatteryOptimizations(act.getPackageName()));
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    @JavascriptInterface
    public void openPerm(final String which) {
        act.runOnUiThread(new Runnable() {
            public void run() {
                try {
                    doOpen(which);
                } catch (Exception e) {
                    openAppDetails();
                }
            }
        });
    }

    private void openAppDetails() {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + act.getPackageName()));
        act.startActivity(i);
    }

    private void doOpen(String which) {
        String pkg = act.getPackageName();
        Uri pkgUri = Uri.parse("package:" + pkg);
        if ("notifications".equals(which)) {
            if (Build.VERSION.SDK_INT >= 33) {
                act.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
            } else {
                act.startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, pkg));
            }
        } else if ("exact".equals(which)) {
            act.startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkgUri));
        } else if ("fullScreen".equals(which)) {
            act.startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkgUri));
        } else if ("battery".equals(which)) {
            act.startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkgUri));
        } else if ("autostart".equals(which)) {
            // Vendor screens differ; try known Huawei/Honor ones, else app details. (*unverified on MagicOS 10)
            String[][] comps = {
                    {"com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
                    {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
                    {"com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"},
            };
            for (String[] c : comps) {
                try {
                    Intent i = new Intent();
                    i.setComponent(new ComponentName(c[0], c[1]));
                    act.startActivity(i);
                    return;
                } catch (Exception ignored) {
                }
            }
            openAppDetails();
        } else {
            openAppDetails();
        }
    }
}
