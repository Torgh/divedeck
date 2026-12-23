package io.github.torgh.divedeck;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/**
 * Runs only while the browser shows Google's sign-in (DriveSignInPlugin). Without it Android freezes
 * the app under the browser within a minute, and Google's answer would find nobody listening. Android
 * allows it about three minutes; after that the answer is taken once the diver goes back to the app.
 */
public class SignInService extends Service {

    static final String TEXT = "text";
    private static final String CHANNEL = "sign-in";

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String text = intent == null ? null : intent.getStringExtra(TEXT);
        String shown = text == null || text.isEmpty() ? "DiveDeck" : text;
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, "Google Drive", NotificationManager.IMPORTANCE_LOW));
        Notification notification = new Notification.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_popup_sync).setContentTitle("DiveDeck").setContentText(shown).build();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) startForeground(1, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE);
            else startForeground(1, notification);
        } catch (IllegalStateException e) {
            // Android won't have it now: the answer waits until the diver is back in the app.
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onTimeout(int startId) {
        stopSelf();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
