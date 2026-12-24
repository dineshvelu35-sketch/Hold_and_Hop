package com.superapps.holdandhop;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        if (Reminders.ACTION.equals(intent.getAction()) && Reminders.enabled(c)) Reminders.show(c);
        Reminders.sync(c); // line up the next one (this also runs after a reboot or an app update)
    }
}
