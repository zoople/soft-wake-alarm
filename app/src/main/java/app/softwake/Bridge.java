package app.softwake;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.WindowManager;
import org.json.JSONArray;
import java.io.File;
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

    /** Gives screen brightness back to the system setting (used after a preview in Settings). */
    @JavascriptInterface
    public void resetBrightness() {
        lastBrightness = -1;
        act.runOnUiThread(new Runnable() {
            public void run() {
                WindowManager.LayoutParams lp = act.getWindow().getAttributes();
                lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
                act.getWindow().setAttributes(lp);
            }
        });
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

    /* ---- real bird recordings: downloaded once by the phone into app storage, then played offline ---- */
    private static volatile boolean birdsBusy = false;
    private static volatile int birdsPercent = 0;
    private static volatile String birdsError = "";
    private static volatile String birdsCurrent = "";

    private File birdsDir() {
        return new File(act.getFilesDir(), "birds");
    }

    @JavascriptInterface
    public String birdsStatus() {
        try {
            JSONObject o = new JSONObject();
            JSONArray files = new JSONArray();
            File[] list = birdsDir().listFiles();
            if (list != null) {
                java.util.Arrays.sort(list);
                for (File f : list) if (f.isFile() && (f.getName().endsWith(".mp3") || f.getName().endsWith(".ogg")) && f.length() > 0) files.put(f.getName());
            }
            o.put("dir", "file://" + birdsDir().getAbsolutePath() + "/");
            o.put("files", files);
            o.put("busy", birdsBusy);
            o.put("percent", birdsPercent);
            o.put("current", birdsCurrent);
            o.put("error", birdsError);
            return o.toString();
        } catch (Exception e) {
            return "{\"files\":[]}";
        }
    }

    /** json: [{"name":"x.mp3","url":"https://...","bytes":123}, ...]. Runs on a background thread; poll birdsStatus(). */
    @JavascriptInterface
    public synchronized void downloadBirds(final String json) {
        if (birdsBusy) return;
        birdsBusy = true;
        birdsPercent = 0;
        birdsError = "";
        new Thread(new Runnable() {
            public void run() {
                try {
                    JSONArray a = new JSONArray(json);
                    final int n = a.length();
                    for (int i = 0; i < n; i++) {
                        JSONObject o = a.getJSONObject(i);
                        final int idx = i;
                        birdsCurrent = o.getString("title");
                        String err = BirdDownloader.fetchWithRetry(birdsDir(), o.getString("name"), o.getString("url"),
                                o.getLong("bytes"), new BirdDownloader.Progress() {
                                    public void update(long done, long total) {
                                        int p = total > 0 ? (int) Math.min(100, done * 100 / total) : 0;
                                        birdsPercent = (idx * 100 + p) / n;
                                    }
                                });
                        if (err != null) { birdsError = o.getString("title") + ": " + err; }
                        birdsPercent = ((i + 1) * 100) / n;
                        try { Thread.sleep(1500); } catch (InterruptedException e) { break; } // be gentle with archive.org
                    }
                } catch (Exception e) {
                    birdsError = "Download failed: " + e.getMessage();
                } finally {
                    birdsCurrent = "";
                    birdsBusy = false;
                }
            }
        }, "birds-download").start();
    }

    @JavascriptInterface
    public void deleteBirds() {
        if (birdsBusy) return;
        File[] list = birdsDir().listFiles();
        if (list != null) for (File f : list) f.delete();
        birdsError = "";
        birdsPercent = 0;
    }

    /* ---- torch (flashlight) ----
       torchMax: 0 = no torch, 1 = on/off only, >1 = number of brightness steps (Android 13+ on supporting phones). */
    private CameraManager cam;
    private String torchId;
    private int torchMax = -1;
    private int torchNow = 0;

    private synchronized void torchInit() {
        if (torchMax >= 0) return;
        torchMax = 0;
        try {
            cam = (CameraManager) act.getSystemService(Context.CAMERA_SERVICE);
            for (String id : cam.getCameraIdList()) {
                CameraCharacteristics cc = cam.getCameraCharacteristics(id);
                Boolean flash = cc.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                Integer facing = cc.get(CameraCharacteristics.LENS_FACING);
                if (flash != null && flash && facing != null && facing == CameraCharacteristics.LENS_FACING_BACK) {
                    torchId = id;
                    torchMax = 1;
                    if (Build.VERSION.SDK_INT >= 33) {
                        Integer m = cc.get(CameraCharacteristics.FLASH_INFO_STRENGTH_MAXIMUM_LEVEL);
                        if (m != null && m > 1) torchMax = m;
                    }
                    break;
                }
            }
        } catch (Exception ignored) {
        }
    }

    @JavascriptInterface
    public int torchLevels() {
        torchInit();
        return torchMax;
    }

    /** f is 0..1. Returns the level actually set (0 = off). Phones without brightness steps switch on at f >= 0.5. */
    @JavascriptInterface
    public synchronized int setTorch(float f) {
        torchInit();
        if (torchMax <= 0) return 0;
        int level;
        if (f <= 0.02f) level = 0;
        else if (torchMax > 1) level = Math.max(1, Math.min(torchMax, Math.round(f * torchMax)));
        else level = f >= 0.5f ? 1 : 0;
        return setTorchLevel(level);
    }

    /** Exact hardware level: 0 = off, 1..torchLevels() = brightness step (on/off phones: any level above 0 = on). Returns the level set. */
    @JavascriptInterface
    public synchronized int setTorchLevel(int level) {
        torchInit();
        if (torchMax <= 0) return 0;
        level = Math.max(0, Math.min(torchMax, level));
        if (level == torchNow) return level;
        try {
            if (level == 0) cam.setTorchMode(torchId, false);
            else if (torchMax > 1 && Build.VERSION.SDK_INT >= 33) cam.turnOnTorchWithStrengthLevel(torchId, level);
            else cam.setTorchMode(torchId, true);
            torchNow = level;
        } catch (Exception ignored) {
        }
        return torchNow;
    }

    void torchOff() {
        if (torchMax > 0 && torchNow != 0) setTorch(0f);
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
        torchOff();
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
