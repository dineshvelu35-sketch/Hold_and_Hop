package com.superapps.holdandhop;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

import java.io.File;
import java.io.FileOutputStream;

/**
 * The whole app is one screen: a WebView that runs the game from the APK's own files
 * (web/dist/index.html, copied to assets/www by "node web/build.mjs --android").
 * The game talks to this class through window.HHNative.
 */
public class MainActivity extends Activity {
    private static final String START = "file:///android_asset/www/index.html";
    private static final int FLOOR = 0xFF74CBBD;
    private static final int REQ_NOTIFY = 7;

    private FrameLayout root;
    private WebView web;
    private Ads ads;
    // safe areas in CSS pixels, read by the page so nothing sits under the status or gesture bar
    private volatile int insetTop;
    private volatile int insetBottom;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        root = new FrameLayout(this);
        root.setBackgroundColor(FLOOR);
        web = new WebView(this);
        web.setBackgroundColor(FLOOR);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        edgeToEdge();
        setupWeb();
        ads = new Ads(this, web);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        }
        Reminders.sync(this);
        joinCode = inviteCode(getIntent());
        web.loadUrl(START);
    }

    // Opened from a group invite (holdnhop://join?g=CODE). The code goes to the game once the page has loaded.
    private String joinCode;
    private boolean pageReady;

    private static String inviteCode(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        String code = data == null ? null : data.getQueryParameter("g");
        if (code != null) code = code.replaceAll("[^A-Za-z0-9]", "");
        return code == null || code.isEmpty() || code.length() > 10 ? null : code;
    }

    private void sendJoinCode() {
        if (joinCode == null || !pageReady) return;
        js("window.__hhJoin&&window.__hhJoin('" + joinCode + "')");
        joinCode = null;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String code = inviteCode(intent);
        if (code != null) { joinCode = code; sendJoinCode(); }
    }

    private void setupWeb() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // scores and settings live in localStorage
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setTextZoom(100); // the game has its own "Bigger text" switch
        // keep the game's own light colours when the phone is in dark mode
        if (Build.VERSION.SDK_INT >= 33) s.setAlgorithmicDarkeningAllowed(false);
        else if (Build.VERSION.SDK_INT >= 29) s.setForceDark(WebSettings.FORCE_DARK_OFF);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setHapticFeedbackEnabled(false);
        if (Build.VERSION.SDK_INT >= 26) web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        web.addJavascriptInterface(new Bridge(), "HHNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (url.toString().startsWith("file:///android_asset/")) return false;
                // WhatsApp links and anything else from outside open in their own app
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (ActivityNotFoundException e) {
                    // nothing on this phone can open it
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pushInsets();
                pageReady = true;
                sendJoinCode();
            }
        });
    }

    /** Draw under the status and gesture bars, and tell the page how much room they take. */
    private void edgeToEdge() {
        Window w = getWindow();
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) w.setNavigationBarContrastEnforced(false);
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                int dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                c.setSystemBarsAppearance(dark, dark);
            }
        } else {
            int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            w.getDecorView().setSystemUiVisibility(flags);
        }
        root.setOnApplyWindowInsetsListener((v, in) -> {
            int top, bottom, keyboard;
            if (Build.VERSION.SDK_INT >= 30) {
                Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                top = bars.top;
                bottom = bars.bottom;
                keyboard = in.getInsets(WindowInsets.Type.ime()).bottom;
            } else {
                top = in.getSystemWindowInsetTop();
                bottom = in.getStableInsetBottom();
                int all = in.getSystemWindowInsetBottom();
                keyboard = all > bottom ? all : 0;
            }
            v.setPadding(0, 0, 0, keyboard); // the page shrinks to sit above the keyboard
            float density = getResources().getDisplayMetrics().density;
            insetTop = Math.round(top / density);
            insetBottom = keyboard > 0 ? 0 : Math.round(bottom / density);
            pushInsets();
            return in;
        });
    }

    private void pushInsets() {
        if (web == null) return;
        web.post(() -> js("window.__hhInsets&&window.__hhInsets(" + insetTop + "," + insetBottom + ")"));
    }

    private void js(String code) {
        if (web != null) web.evaluateJavascript(code, null);
    }

    // ---------- back button ----------
    private void goBack() {
        if (web == null) return;
        // the game closes its own screens first, and says so by answering 1
        web.evaluateJavascript("(window.__hhBack&&window.__hhBack())?1:0", answer -> {
            if (!"1".equals(answer)) moveTaskToBack(true);
        });
    }

    @Override
    public void onBackPressed() {
        goBack(); // Android 12 and older come through here
    }

    // ---------- sharing ----------
    private void shareScore(String text, String dataUrl) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.putExtra(Intent.EXTRA_TEXT, text);
        Uri picture = saveCard(dataUrl);
        if (picture != null) {
            send.setType("image/jpeg");
            send.putExtra(Intent.EXTRA_STREAM, picture);
            send.setClipData(ClipData.newRawUri(getString(R.string.app_name), picture));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } else {
            send.setType("text/plain");
        }
        // straight to WhatsApp when it is on the phone, otherwise the normal share sheet
        for (String app : new String[] {"com.whatsapp", "com.whatsapp.w4b"}) {
            try {
                startActivity(new Intent(send).setPackage(app));
                return;
            } catch (ActivityNotFoundException e) {
                // not installed, try the next one
            }
        }
        try {
            startActivity(Intent.createChooser(send, getString(R.string.share_title)));
        } catch (ActivityNotFoundException e) {
            // no app can share
        }
    }

    private Uri saveCard(String dataUrl) {
        if (dataUrl == null || !dataUrl.startsWith("data:image/")) return null;
        int comma = dataUrl.indexOf(',');
        if (comma < 0) return null;
        try {
            byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
            File file = ShareProvider.file(this);
            File dir = file.getParentFile();
            if (dir != null) dir.mkdirs();
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(bytes);
            }
            // a new name each time, so WhatsApp never shows an old picture
            return Uri.parse("content://" + getPackageName() + ".share/hold-and-hop-" + System.currentTimeMillis() + ".jpg");
        } catch (Exception e) {
            return null;
        }
    }

    // ---------- 7pm reminder ----------
    private void setReminder(boolean on) {
        if (on && Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFY);
            return;
        }
        Reminders.set(this, on);
        js("window.__hhRemindSet&&window.__hhRemindSet(" + on + ")");
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != REQ_NOTIFY) return;
        boolean allowed = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        Reminders.set(this, allowed);
        js(allowed ? "window.__hhRemindSet&&window.__hhRemindSet(true)" : "window.__hhRemindDenied&&window.__hhRemindDenied()");
    }

    // ---------- lifecycle ----------
    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /** What the game can ask the phone to do. Each method is called from the page as HHNative.name(). */
    final class Bridge {
        @JavascriptInterface
        public int insetTop() {
            return insetTop;
        }

        @JavascriptInterface
        public int insetBottom() {
            return insetBottom;
        }

        @JavascriptInterface
        public String appVersion() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public String shareLink() {
            return BuildConfig.SHARE_LINK;
        }

        @JavascriptInterface
        public double fontScale() {
            return getResources().getConfiguration().fontScale;
        }

        @JavascriptInterface
        public void share(final String text, final String pictureDataUrl) {
            runOnUiThread(() -> shareScore(text, pictureDataUrl));
        }

        @JavascriptInterface
        public boolean reminderOn() {
            return Reminders.enabled(MainActivity.this);
        }

        @JavascriptInterface
        public void setDailyReminder(final boolean on) {
            runOnUiThread(() -> setReminder(on));
        }

        @JavascriptInterface
        public boolean rewardedReady() {
            return ads != null && ads.rewardedReady();
        }

        @JavascriptInterface
        public void adsPrime() {
            runOnUiThread(() -> ads.prime());
        }

        /** Answers later with window.__hhAdDone(true|false). */
        @JavascriptInterface
        public void showRewarded() {
            runOnUiThread(() -> ads.showRewarded());
        }

        /** Answers later with window.__hhInterDone(). */
        @JavascriptInterface
        public void showInterstitial() {
            runOnUiThread(() -> ads.showInterstitial());
        }
    }
}
