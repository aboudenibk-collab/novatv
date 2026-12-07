package com.novatv.player;

import android.app.Activity;
import android.app.UiModeManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Enveloppe Android TV : affiche l'application web (assets/www) dans une WebView plein écran. */
public class MainActivity extends Activity {
    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0d0f14"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);                 // profils et favoris (localStorage)
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setAllowUniversalAccessFromFileURLs(true);  // appels aux serveurs IPTV sans blocage CORS
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        UiModeManager ui = (UiModeManager) getSystemService(UI_MODE_SERVICE);
        boolean tv = ui != null && ui.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;
        if (tv) s.setUserAgentString(s.getUserAgentString() + " NovaTV-TV");   // active l'interface télécommande

        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        web.loadUrl("file:///android_asset/www/index.html");
        web.requestFocus();
    }

    /** Transmet à l'application web les touches que la WebView ne reçoit pas d'elle-même. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getAction() == KeyEvent.ACTION_DOWN) {
            int js = 0;
            switch (e.getKeyCode()) {
                case KeyEvent.KEYCODE_CHANNEL_UP: js = 33; break;
                case KeyEvent.KEYCODE_CHANNEL_DOWN: js = 34; break;
                case KeyEvent.KEYCODE_MEDIA_PLAY: js = 415; break;
                case KeyEvent.KEYCODE_MEDIA_PAUSE: js = 19; break;
                case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: js = 10252; break;
                case KeyEvent.KEYCODE_MEDIA_STOP: js = 413; break;
                case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: js = 417; break;
                case KeyEvent.KEYCODE_MEDIA_REWIND: js = 412; break;
                case KeyEvent.KEYCODE_PROG_YELLOW: js = 405; break;
            }
            if (js != 0) { web.evaluateJavascript("window.novaKey && novaKey(" + js + ")", null); return true; }
        }
        return super.dispatchKeyEvent(e);
    }

    /** Retour : ferme le plein écran / revient à l'accueil ; sinon met l'app en arrière-plan. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.novaBack ? novaBack() : false", v -> {
            if (!"true".equals(v)) moveTaskToBack(true);
        });
    }

    @Override protected void onPause() { super.onPause(); web.evaluateJavascript("var v=document.getElementById('video'); v && v.pause()", null); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
}
