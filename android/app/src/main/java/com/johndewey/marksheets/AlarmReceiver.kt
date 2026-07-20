package com.johndewey.marksheets

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        Thread {
            try { Poller.check(context) } finally {
                AlarmScheduler.schedule(context)
                pending.finish()
            }
        }.start()
    }
}
