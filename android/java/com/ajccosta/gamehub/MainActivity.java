package com.ajccosta.gamehub;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;
import java.util.Arrays;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

/** Game Hub in one WebView. Games, rooms and everything on screen are the web hub's own (../src). */
public class MainActivity extends Activity {
  private static final int ASK_LEND = 1, ASK_NOTES = 2;
  /** What the hub's page may use of the phone, and the permission each needs from the player. */
  private static final Map<String, String> LENDS = Map.of(
      PermissionRequest.RESOURCE_AUDIO_CAPTURE, Manifest.permission.RECORD_AUDIO,   // voice calls
      PermissionRequest.RESOURCE_VIDEO_CAPTURE, Manifest.permission.CAMERA);        // reading QR codes
  private static final Pattern RGB = Pattern.compile("rgb\\((\\d+), (\\d+), (\\d+)\\)");

  private FrameLayout root;
  private Page web;
  private View full;                 // what the page put on the full screen, if anything
  private boolean ready;             // the page can take links
  private boolean room;              // the player is in one
  private String link;               // one it hasn't taken yet
  private PermissionRequest asking;  // the page's request waiting for the player's answer

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    root = new FrameLayout(this);
    root.setBackgroundColor(getColor(R.color.page));
    root.setOnApplyWindowInsetsListener((v, insets) -> fit(insets));
    setContentView(root);
    edgeToEdge();
    web = makeWeb();
    root.addView(web);
    // Not when the system brings back an app it had closed: that link was taken long ago.
    if (saved == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) link = getIntent().getDataString();
    web.loadUrl(Site.HOME);
    if (Build.VERSION.SDK_INT >= 33) {
      getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
    }
  }

  /**
   * The page. A few minutes after a page goes out of sight the WebView freezes it, timers and all, and a
   * room lives on its timers (heartbeats, clocks, computer players). So while running it stays "in sight".
   */
  private static class Page extends WebView {
    private boolean running;
    Page(Activity a) { super(a); }
    void keepRunning(boolean on) { running = on; onWindowVisibilityChanged(getWindowVisibility()); }
    @Override protected void onWindowVisibilityChanged(int now) { super.onWindowVisibilityChanged(running ? VISIBLE : now); }
  }

  private Page makeWeb() {
    Page w = new Page(this);
    w.setBackgroundColor(Color.TRANSPARENT);
    WebSettings s = w.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setUseWideViewPort(true);
    s.setMediaPlaybackRequiresUserGesture(false);  // friends' voices, and sounds of moves made elsewhere
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
    w.addJavascriptInterface(new Bridge(this, versionCode()), "GameHubApp");
    w.setWebViewClient(new Client());
    w.setWebChromeClient(new Chrome());
    return w;
  }

  private int versionCode() {
    try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; }
    catch (PackageManager.NameNotFoundException e) { return 0; }
  }

  private class Client extends WebViewClient {
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
      return Site.has(r.getUrl()) ? Site.open(getAssets(), r.getUrl()) : null;
    }
    /** The app shows only the hub; anywhere else it would go opens in the browser. */
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
      if (!r.isForMainFrame() || Site.has(r.getUrl())) return false;
      openOutside(r.getUrl().toString());
      return true;
    }
    @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) { ready = false; }
    /** Android ran out of memory for the page: start it again instead of closing the app. */
    @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
      leaveFull();
      root.removeAllViews();
      web.destroy();
      ready = false;
      web = makeWeb();
      root.addView(web);
      web.loadUrl(Site.HOME);
      return true;
    }
  }

  private class Chrome extends WebChromeClient {
    @Override public void onShowCustomView(View view, CustomViewCallback done) {
      leaveFull();
      full = view;
      full.setBackgroundColor(Color.BLACK);
      root.addView(full);
      bars(false);
    }
    @Override public void onHideCustomView() { leaveFull(); }

    @Override public void onPermissionRequest(PermissionRequest r) {
      String[] wants = r.getResources();
      String[] needs = Arrays.stream(wants).map(LENDS::get).toArray(String[]::new);
      if (!Site.has(r.getOrigin().buildUpon().path(Site.ROOT).build()) || Arrays.asList(needs).contains(null)) { r.deny(); return; }
      if (allowed(needs)) { r.grant(wants); return; }
      if (asking != null) asking.deny();
      asking = r;
      requestPermissions(needs, ASK_LEND);
    }
    @Override public void onPermissionRequestCanceled(PermissionRequest r) { if (asking == r) asking = null; }
  }

  private boolean allowed(String[] permissions) {
    for (String p : permissions) if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false;
    return true;
  }

  @Override public void onRequestPermissionsResult(int ask, String[] names, int[] answers) {
    if (ask != ASK_LEND || asking == null) return;
    if (names.length > 0 && allowed(names)) asking.grant(asking.getResources()); else asking.deny();
    asking = null;
  }

  // Links: an invite, a shared game, or the browser's answer to a sign-in (readLink in src/app.js).

  @Override protected void onNewIntent(Intent i) {
    super.onNewIntent(i);
    if (i.getDataString() == null) return;
    link = i.getDataString();
    passLink();
  }
  void pageReady() { ready = true; passLink(); }
  private void passLink() {
    if (!ready || link == null) return;
    web.evaluateJavascript("hubApp.link(" + JSONObject.quote(link) + ")", null);
    link = null;
  }

  void openOutside(String url) {
    Uri u = Uri.parse(url);
    if (!"https".equals(u.getScheme()) && !"http".equals(u.getScheme())) return;
    try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); }
    catch (ActivityNotFoundException e) { /* a phone without a browser */ }
  }

  /** The page takes a step back (BACK in src/main.js); with nowhere to go, the app steps aside, still running. */
  private void back() {
    if (!ready) { moveTaskToBack(true); return; }
    web.evaluateJavascript("hubApp.back()", went -> { if (!"true".equals(went)) moveTaskToBack(true); });
  }
  @SuppressWarnings("deprecation") @Override public void onBackPressed() { back(); }  // before Android 13

  void keepAwake(boolean on) {
    int flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
    if (on) getWindow().addFlags(flag); else getWindow().clearFlags(flag);
  }

  // A room (RoomService). Android lets the service start only while the app is on the screen, so it starts
  // with the room. Coming and going start it again: once it runs that only renews it.

  void inRoom(boolean on) {
    room = on;
    web.keepRunning(on);
    keepRoom();
    if (!on || Build.VERSION.SDK_INT < 33) return;
    // Asked until answered. The room stays connected either way; only its notification needs this.
    String notes = Manifest.permission.POST_NOTIFICATIONS;
    if (checkSelfPermission(notes) != PackageManager.PERMISSION_GRANTED && !shouldShowRequestPermissionRationale(notes)) {
      requestPermissions(new String[] {notes}, ASK_NOTES);
    }
  }
  private void keepRoom() {
    Intent service = new Intent(this, RoomService.class);
    if (!room) { stopService(service); return; }
    try { startService(service); }
    catch (IllegalStateException e) { /* off the screen already: onStart tries again */ }
  }
  @Override protected void onStart() { super.onStart(); if (room) keepRoom(); }
  @Override protected void onStop() { if (room) keepRoom(); super.onStop(); }

  @Override public void onConfigurationChanged(Configuration c) {
    setTheme(R.style.Hub);  // light or dark may have changed, and the page asks the theme
    super.onConfigurationChanged(c);
  }

  @Override protected void onDestroy() {
    room = false;
    keepRoom();
    root.removeAllViews();
    web.destroy();
    super.onDestroy();
  }

  // The screen: the page sits between the system's bars and above the keyboard, on its own colour. Full
  // screen covers everything, and the page keeps clear of the notch itself (safe-area-inset in styles.css).

  private void leaveFull() {
    if (full == null) return;
    root.removeView(full);
    full = null;
    bars(true);
  }

  @SuppressWarnings("deprecation") private void edgeToEdge() {
    WindowManager.LayoutParams p = getWindow().getAttributes();
    if (Build.VERSION.SDK_INT >= 30) {
      getWindow().setDecorFitsSystemWindows(false);
      p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
    } else {
      root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
      if (Build.VERSION.SDK_INT >= 28) p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
    }
    getWindow().setAttributes(p);
  }

  @SuppressWarnings("deprecation") private WindowInsets fit(WindowInsets insets) {
    if (Build.VERSION.SDK_INT >= 30) {
      int bars = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout();
      Insets i = insets.getInsets(full == null ? bars | WindowInsets.Type.ime() : WindowInsets.Type.ime());
      root.setPadding(i.left, i.top, i.right, i.bottom);
      return full == null ? WindowInsets.CONSUMED : insets;
    }
    if (full != null) root.setPadding(0, 0, 0, 0);
    else root.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
    return full == null ? insets.consumeSystemWindowInsets() : insets;
  }

  @SuppressWarnings("deprecation") private void bars(boolean show) {
    if (Build.VERSION.SDK_INT >= 30) {
      WindowInsetsController c = getWindow().getInsetsController();
      c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
      if (show) c.show(WindowInsets.Type.systemBars()); else c.hide(WindowInsets.Type.systemBars());
    } else {
      int hide = View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
      int now = root.getSystemUiVisibility();
      root.setSystemUiVisibility(show ? now & ~hide : now | hide);
    }
    root.requestApplyInsets();
  }

  @SuppressWarnings("deprecation") void paint(String rgb) {
    Matcher m = RGB.matcher(rgb);
    if (!m.matches()) return;
    int color = Color.rgb(Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3)));
    root.setBackgroundColor(color);
    boolean light = Color.luminance(color) > 0.5;
    if (Build.VERSION.SDK_INT >= 30) {
      int dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
      getWindow().getInsetsController().setSystemBarsAppearance(light ? dark : 0, dark);
    } else {
      int dark = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
      int now = root.getSystemUiVisibility();
      root.setSystemUiVisibility(light ? now | dark : now & ~dark);
    }
  }
}
