package com.johndewey.marksheets

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

class MainActivity : AppCompatActivity() {
    private lateinit var web: WebView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33 &&
            ActivityCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        }
        web = WebView(this)
        setContentView(web)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.mediaPlaybackRequiresUserGesture = false
        web.webViewClient = WebViewClient()
        web.webChromeClient = WebChromeClient()
        web.addJavascriptInterface(AuthBridge(this), "AndroidBridge")
        val prefs = getSharedPreferences("jd", Context.MODE_PRIVATE)
        val server = prefs.getString("origin", "http://salon.local:4100")!!
        val openInbox = intent.getBooleanExtra("open_inbox", false)
        web.loadUrl(if (openInbox) "$server/#/inbox" else server)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else finish()
            }
        })
        val work = PeriodicWorkRequestBuilder<NotifWorker>(15, TimeUnit.MINUTES).build()
        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            "jd-notify", ExistingPeriodicWorkPolicy.KEEP, work)
    }
}

class AuthBridge(private val ctx: Context) {
    @JavascriptInterface
    fun setAuth(token: String, origin: String) {
        ctx.getSharedPreferences("jd", Context.MODE_PRIVATE).edit()
            .putString("token", token).putString("origin", origin).apply()
    }

    @JavascriptInterface
    fun clearAuth() {
        ctx.getSharedPreferences("jd", Context.MODE_PRIVATE).edit()
            .remove("token").apply()
    }
}
