package io.byoplayer.sirajmunir;

import android.app.Activity;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.JavascriptInterface;
import android.util.Base64;

/* Siraj Munir: a small WebView shell for the Quran app.
 * It loads the app from assets/www and exposes the same bridge name the shared
 * web code looks for (window.MimoNative). The Quran section never calls it, so
 * every method here is a stub except exit; keeping the name means the shared
 * files need no branch for "is there a bridge". */
public class MainActivity extends Activity {
    private WebView web;

    public class Bridge {
        @JavascriptInterface public void exit() { runOnUiThread(new Runnable() { public void run() { finish(); } }); }
        @JavascriptInterface public boolean isTV() { return true; }
        @JavascriptInterface public void fetch(String cb, String url, String ua, int ms) { fail(cb, "the network bridge is not part of this app"); }
        @JavascriptInterface public void fetchH(String cb, String url, String ua, int ms, String headers) { fail(cb, "the network bridge is not part of this app"); }
        @JavascriptInterface public String read(String id, int off) { return ""; }
        private void fail(String cb, String why) {
            if (cb == null) return;
            final String js = "window['" + cb + "']&&window['" + cb + "'](" + quote("{\"error\":\"" + why + "\"}") + ")";
            runOnUiThread(new Runnable() { public void run() { web.evaluateJavascript(js, null); } });
        }
        private String quote(String s) { return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\""; }
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.setBackgroundColor(0xFF0B0D12);
        web.addJavascriptInterface(new Bridge(), "MimoNative");
        setContentView(web);
        hideBars();
        web.loadUrl("file:///android_asset/www/index.html");
    }

    private void hideBars() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    /* Use the same Back action as Siraj's remote and on-screen buttons. */
    @Override public boolean onKeyDown(int code, KeyEvent e) {
        if (code == KeyEvent.KEYCODE_BACK) {
            if (web == null) { finish(); return true; }
            web.evaluateJavascript(BACK_JS, value -> {
                if (value == null || !value.contains("handled")) finish();
            });
            return true;
        }
        return super.onKeyDown(code, e);
    }

    private static final String BACK_JS =
        "(function(){try{return window.SirajNav&&window.SirajNav.back()?'handled':'none';"
      + "}catch(err){return 'error';}})()";
}
