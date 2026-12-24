package com.superapps.holdandhop;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import java.util.Calendar;
import java.util.TimeZone;

/** One notification a day at 7pm India time, when the new course opens. Works with no server. */
final class Reminders {
    static final String ACTION = "com.superapps.holdandhop.REMIND";
    private static final String PREFS = "hh";
    private static final String KEY = "remind";
    private static final String CHANNEL = "daily";

    private Reminders() {}

    static boolean enabled(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY, false);
    }

    static void set(Context c, boolean on) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY, on).apply();
        sync(c);
    }

    /** Sets (or clears) the next alarm. Safe to call any time: on launch, after a reboot, after an update. */
    static void sync(Context c) {
        AlarmManager alarms = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        Intent fire = new Intent(c, ReminderReceiver.class).setAction(ACTION);
        PendingIntent pending = PendingIntent.getBroadcast(c, 1, fire, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        alarms.cancel(pending);
        if (enabled(c)) alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextSevenPm(System.currentTimeMillis()), pending);
    }

    static long nextSevenPm(long now) {
        Calendar cal = Calendar.getInstance(TimeZone.getTimeZone("Asia/Kolkata"));
        cal.setTimeInMillis(now);
        cal.set(Calendar.HOUR_OF_DAY, 19);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= now + 60_000L) cal.add(Calendar.DAY_OF_YEAR, 1);
        return cal.getTimeInMillis();
    }

    static void show(Context c) {
        NotificationManager manager = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.channel_daily), NotificationManager.IMPORTANCE_DEFAULT));
            b = new Notification.Builder(c, CHANNEL);
        } else {
            b = new Notification.Builder(c);
        }
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, 2, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String[] lines = c.getResources().getStringArray(R.array.daily_lines);
        String line = lines[(int) ((System.currentTimeMillis() / 86_400_000L) % lines.length)];
        b.setSmallIcon(R.drawable.ic_stat_hop)
                .setColor(0xFFF04A3A)
                .setContentTitle(c.getString(R.string.daily_title))
                .setContentText(line)
                .setStyle(new Notification.BigTextStyle().bigText(line))
                .setContentIntent(tap)
                .setAutoCancel(true);
        try {
            manager.notify(1, b.build());
        } catch (SecurityException e) {
            // notifications were turned off for the app
        }
    }
}
