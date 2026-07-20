package com.johndewey.marksheets

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

object Checker {
    fun check(ctx: Context): Boolean {
        val prefs = ctx.getSharedPreferences("jd", Context.MODE_PRIVATE)
        val token = prefs.getString("token", null) ?: return true
        val origin = prefs.getString("origin", null) ?: return true
        return try {
            val conn = URL("$origin/api/notifications").openConnection() as HttpURLConnection
            conn.connectTimeout = 6000
            conn.readTimeout = 6000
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
                alert(ctx, title + extra)
                prefs.edit().putLong("lastNotifiedId", maxId).apply()
            }
            true
        } catch (e: Exception) {
            false
        }
    }

    private fun alert(ctx: Context, text: String) {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(
                NotificationChannel("jd_school", "School notifications", NotificationManager.IMPORTANCE_HIGH))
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
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        nm.notify((System.currentTimeMillis() % 100000).toInt(), n)
    }
}
