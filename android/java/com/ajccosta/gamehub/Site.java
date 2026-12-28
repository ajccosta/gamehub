package com.ajccosta.gamehub;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Map;

/**
 * The hub's files, bundled in the APK under assets/www, answering at the site's own address. So the page
 * is a secure one with working modules and workers, needs no network, and the links it makes are the
 * site's, good for people without the app.
 */
final class Site {
  static final String HOST = "ajccosta.github.io", ROOT = "/gamehub/";
  static final String HOME = "https://" + HOST + ROOT;

  private static final Map<String, String> TYPES = Map.of(
      "html", "text/html", "js", "text/javascript", "mjs", "text/javascript", "css", "text/css",
      "svg", "image/svg+xml", "png", "image/png", "json", "application/json",
      "wasm", "application/wasm", "woff2", "font/woff2", "m4a", "audio/mp4");

  static boolean has(Uri url) {
    return "https".equals(url.getScheme()) && HOST.equals(url.getHost()) && url.getPath() != null && url.getPath().startsWith(ROOT);
  }

  /** The bundled file at a URL of the site, or "not found": never the network, or versions would mix. */
  static WebResourceResponse open(AssetManager assets, Uri url) {
    String path = url.getPath().substring(ROOT.length());
    if (path.isEmpty()) path = "index.html";
    String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
    Map<String, String> headers = Map.of("Cache-Control", "no-cache");
    try {
      return new WebResourceResponse(type, "utf-8", 200, "OK", headers, assets.open("www/" + path));
    } catch (IOException e) {
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers, new ByteArrayInputStream(new byte[0]));
    }
  }
}
