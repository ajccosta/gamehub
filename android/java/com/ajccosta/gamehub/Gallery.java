package com.ajccosta.gamehub;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import java.io.IOException;
import java.io.OutputStream;

/** Pictures the player saves (src/save.js), in the gallery's "Game Hub" album. */
final class Gallery {
  private Gallery() {}

  /** Android 10 and newer take an app's own pictures without a permission; older ones don't, so there it's false. */
  static boolean save(Context app, String name, String png) {
    if (Build.VERSION.SDK_INT < 29) return false;
    ContentResolver files = app.getContentResolver();
    Uri at = null;
    try {
      byte[] bytes = Base64.decode(png, Base64.DEFAULT);
      ContentValues about = new ContentValues();
      about.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
      about.put(MediaStore.MediaColumns.MIME_TYPE, "image/png");
      about.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Game Hub");
      at = files.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), about);
      if (at == null) return false;
      try (OutputStream out = files.openOutputStream(at)) {
        if (out == null) throw new IOException("no file");
        out.write(bytes);
      }
      return true;
    } catch (IOException | RuntimeException e) {
      if (at != null) files.delete(at, null, null);
      return false;
    }
  }
}
