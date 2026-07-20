package com.johndewey.marksheets

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class NotifWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    override fun doWork(): Result {
        val prefs = applicationContext.getSharedPreferences("jd", Context.MODE_PRIVATE)
        val token = prefs.getString("token", null) ?: return Result.success()
        val origin = prefs.getString("origin", null) ?: return Result.success()
        return try {
            val conn = URL("$origin/api/notifications").openConnection() as HttpURLConnection
            conn.connectTimeout = 8000
            conn.readTimeout = 8000
            conn.setRequestProperty("Authorization", "Bearer $token")
            val body = conn.inputStream.bufferedReader().readText()
            conn.disconnect()
            val json = JSONObject(body)
            val unread = json.optInt("unread", 0)
            val items = json.optJSONArray("items")
            val maxId = if (items != null && items.length() > 0) items.getJSONObject(0).optLong("id", 0) else 0
            val lastId = prefs.getLong("lastNotifiedId", 0)
            if (unread > 0 && maxId > lastId) {
                val title = if (items != null && items.length() > 0)
                    items.getJSONObject(0).optString("title", "New notification") else "New notification"
                val extra = if (unread > 1) " (+${unread - 1} more)" else ""
                notify(title + extra)
                prefs.edit().putLong("lastNotifiedId", maxId).apply()
            }
            Result.success()
        } catch (e: Exception) {
            Result.retry()
        }
    }

    private fun notify(text: String) {
        val ctx = applicationContext
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(
                NotificationChannel("jd_school", "School notifications", NotificationManager.IMPORTANCE_DEFAULT))
        }
        val intent = Intent(ctx, MainActivity::class.java).apply {
            putExtra("open_inbox", true)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(ctx, 0, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n = NotificationCompat.Builder(ctx, "jd_school")
            .setSmallIcon(android.R.drawable.ic_dialog_email)
            .setContentTitle("JD Marksheets")
            .setContentText(text)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        nm.notify(1, n)
    }
}
