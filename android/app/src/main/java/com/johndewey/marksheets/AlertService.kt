package com.johndewey.marksheets

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat

class AlertService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var failures = 0
    private val tick = object : Runnable {
        override fun run() {
            Thread {
                val ok = Checker.check(this@AlertService)
                failures = if (ok) 0 else (failures + 1).coerceAtMost(5)
            }.start()
            val delay = if (failures == 0) 60_000L else (60_000L * (failures + 1))
            handler.postDelayed(this, delay)
        }
    }

    override fun onCreate() {
        super.onCreate()
        startForeground(2, persistentNotification())
        handler.removeCallbacks(tick)
        handler.postDelayed(tick, 3_000)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY

    override fun onDestroy() {
        handler.removeCallbacks(tick)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun persistentNotification(): Notification {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            val ch = NotificationChannel("jd_watch", "Background connection", NotificationManager.IMPORTANCE_MIN)
            ch.setShowBadge(false)
            nm.createNotificationChannel(ch)
        }
        val pi = PendingIntent.getActivity(this, 1,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        return NotificationCompat.Builder(this, "jd_watch")
            .setSmallIcon(android.R.drawable.stat_notify_sync_noanim)
            .setContentTitle("Watching for school alerts")
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setOngoing(true)
            .setContentIntent(pi)
            .build()
    }

    companion object {
        fun start(ctx: Context) {
            val i = Intent(ctx, AlertService::class.java)
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
        }
    }
}
