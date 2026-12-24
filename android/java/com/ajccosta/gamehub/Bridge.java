package com.ajccosta.gamehub;

import android.webkit.JavascriptInterface;

/**
 * What the page can ask of the app (`GameHubApp` in src/app.js). Frames in the page, such as The High
 * Way's, can call these too, so nothing here hands out anything private.
 */
final class Bridge {
  private final MainActivity app;
  private final int version;

  Bridge(MainActivity app, int version) { this.app = app; this.version = version; }

  @JavascriptInterface public int version() { return version; }
  /** The page is up and can take the link the app was opened with. */
  @JavascriptInterface public void ready() { app.runOnUiThread(app::pageReady); }
  @JavascriptInterface public void open(String url) { app.runOnUiThread(() -> app.openOutside(url)); }
  @JavascriptInterface public void awake(boolean on) { app.runOnUiThread(() -> app.keepAwake(on)); }
  /** Whether the player is in a room, which then stays connected with the app off the screen. */
  @JavascriptInterface public void room(boolean on) { app.runOnUiThread(() -> app.inRoom(on)); }
  /** Puts a PNG, in base64, in the phone's gallery. False if it couldn't. */
  @JavascriptInterface public boolean picture(String name, String png) { return Gallery.save(app, name, png); }
  /** The page's background, as CSS writes a computed colour: "rgb(20, 23, 34)". */
  @JavascriptInterface public void paint(String rgb) { app.runOnUiThread(() -> app.paint(rgb)); }
}
