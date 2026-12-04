package app.softwake;

import android.app.Activity;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;

/** Wake screen. Shows over the lock screen, turns the screen on, no way to back out. */
public class WakeActivity extends Activity {
    private WebView web;
    private Bridge bridge;
    private PowerManager.WakeLock wl;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        setShowWhenLocked(true);
        setTurnScreenOn(true);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowManager.LayoutParams lp = getWindow().getAttributes();
        lp.screenBrightness = 0.01f; // start dark; the JS ramp raises it
        // Draw under the camera cut-out / notch. Without this, landscape shows a black bar along that edge.
        if (Build.VERSION.SDK_INT >= 28) {
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        getWindow().setAttributes(lp);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS);

        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "softwake:wake");
        wl.acquire(3 * 60 * 60 * 1000L);

        bridge = new Bridge(this);
        web = new WebView(this);
        web.setBackgroundColor(0xFF000000);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true); // lets pages play the downloaded bird recordings from app storage
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(bridge, "Native");
        setContentView(web);
        hideBars();
        web.loadUrl("file:///android_asset/www/wake.html");
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        web.loadUrl("file:///android_asset/www/wake.html");
    }

    private void hideBars() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onWindowFocusChanged(boolean f) {
        super.onWindowFocusChanged(f);
        if (f) { hideBars(); bridge.reapplyBrightness(); }
    }

    @Override
    protected void onResume() {
        super.onResume();
        bridge.reapplyBrightness();
    }

    @Override
    public void onBackPressed() {
        // intentionally ignored: the only way out is Shift -> Ready for the day, or a snooze code
    }

    @Override
    protected void onDestroy() {
        bridge.restoreVolume();
        bridge.torchOff();
        if (wl != null && wl.isHeld()) wl.release();
        if (web != null) {
            web.loadUrl("about:blank");
            web.destroy();
        }
        super.onDestroy();
    }
}
