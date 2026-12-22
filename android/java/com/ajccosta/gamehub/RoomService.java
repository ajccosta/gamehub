package com.ajccosta.gamehub;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * Runs while the player is in a room, so the room stays connected with the app off the screen: Android
 * cuts the network of an app that has neither a window nor a service like this a few seconds after it
 * leaves. It does nothing itself; the page goes on as before. Its notification leads back to the game.
 */
public class RoomService extends Service {
  private static final String CHANNEL = "room";
  private static final int NOTE = 1;
  // With the screen off the phone would sleep and miss the others' messages. It's kept up this long after
  // the player last left the app, so a forgotten room doesn't empty the battery.
  private static final long AWAKE_MS = 30 * 60 * 1000;

  private PowerManager.WakeLock lock;

  @Override public void onCreate() {
    lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "gamehub:room");
    lock.setReferenceCounted(false);
    getSystemService(NotificationManager.class).createNotificationChannel(
        new NotificationChannel(CHANNEL, getString(R.string.room_channel), NotificationManager.IMPORTANCE_LOW));
  }

  @Override public int onStartCommand(Intent i, int flags, int id) {
    // What the launcher sends, so it brings the running app forward instead of opening a link.
    Intent back = new Intent(this, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
    Notification note = new Notification.Builder(this, CHANNEL)
        .setSmallIcon(R.drawable.room)
        .setColor(getColor(R.color.icon_back))
        .setContentTitle(getString(R.string.room_title))
        .setContentText(getString(R.string.room_text))
        .setContentIntent(PendingIntent.getActivity(this, 0, back, PendingIntent.FLAG_IMMUTABLE))
        .setCategory(Notification.CATEGORY_SERVICE)
        .setShowWhen(false)
        .setOngoing(true)
        .build();
    try {
      if (Build.VERSION.SDK_INT >= 34) startForeground(NOTE, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
      else startForeground(NOTE, note);
      lock.acquire(AWAKE_MS);
    } catch (IllegalStateException e) {
      stopSelf();  // the app left the screen just before; MainActivity starts this again when it's back
    }
    return START_NOT_STICKY;
  }

  @Override public void onDestroy() { lock.release(); }
  @Override public IBinder onBind(Intent i) { return null; }
}
