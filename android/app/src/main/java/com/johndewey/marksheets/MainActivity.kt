package com.johndewey.marksheets

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

class MainActivity : AppCompatActivity() {
    private var web: WebView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33 &&
            ActivityCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        }
        val origin = prefs().getString("origin", null)
        if (origin.isNullOrBlank()) showSetup(null) else loadWeb(origin)
        AlertService.start(this)
        requestBatteryException()
        val work = PeriodicWorkRequestBuilder<NotifWorker>(15, TimeUnit.MINUTES).build()
        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            "jd-notify", ExistingPeriodicWorkPolicy.KEEP, work)
    }

    private fun prefs() = getSharedPreferences("jd", Context.MODE_PRIVATE)

    private fun showSetup(message: String?) {
        web = null
        val brown = Color.parseColor("#3d1e0c")
        val cream = Color.parseColor("#f6efe2")
        val gold = Color.parseColor("#b7891f")
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(cream)
            setPadding(dp(28), dp(28), dp(28), dp(28))
        }
        val title = TextView(this).apply {
            text = "John Dewey Marksheets"
            textSize = 22f
            setTypeface(null, Typeface.BOLD)
            setTextColor(brown)
            gravity = Gravity.CENTER
        }
        val sub = TextView(this).apply {
            text = "Enter the school server address.\nIt is shown on the laptop screen when the server starts\n(for example 192.168.1.5:4100)."
            textSize = 14f
            setTextColor(Color.parseColor("#7a6a55"))
            gravity = Gravity.CENTER
            setPadding(0, dp(10), 0, dp(18))
        }
        val input = EditText(this).apply {
            hint = "192.168.1.5:4100"
            inputType = InputType.TYPE_TEXT_VARIATION_URI
            setText(prefs().getString("origin", "")?.removePrefix("http://") ?: "")
            setTextColor(brown)
            setHintTextColor(Color.parseColor("#b3a48c"))
            setBackgroundColor(Color.WHITE)
            setPadding(dp(14), dp(12), dp(14), dp(12))
        }
        val err = TextView(this).apply {
            text = message ?: ""
            setTextColor(Color.parseColor("#a03427"))
            textSize = 13f
            setPadding(0, dp(10), 0, 0)
        }
        val btn = Button(this).apply {
            text = "Connect"
            setBackgroundColor(gold)
            setTextColor(brown)
            setTypeface(null, Typeface.BOLD)
        }
        btn.setOnClickListener {
            var addr = input.text.toString().trim().removeSuffix("/")
            if (addr.isEmpty()) { err.text = "Please type the address."; return@setOnClickListener }
            if (!addr.startsWith("http://") && !addr.startsWith("https://")) addr = "http://$addr"
            err.text = "Checking…"
            btn.isEnabled = false
            Thread {
                val ok = try {
                    val c = URL(addr).openConnection() as HttpURLConnection
                    c.connectTimeout = 5000; c.readTimeout = 5000
                    val code = c.responseCode; c.disconnect()
                    code in 200..399
                } catch (e: Exception) { false }
                runOnUiThread {
                    btn.isEnabled = true
                    if (ok) {
                        prefs().edit().putString("origin", addr).apply()
                        loadWeb(addr)
                    } else {
                        err.text = "Could not reach $addr\nCheck the phone is on the school WiFi and the server is running."
                    }
                }
            }.start()
        }
        val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        lp.topMargin = dp(12)
        root.addView(title); root.addView(sub); root.addView(input)
        root.addView(btn, lp); root.addView(err)
        setContentView(root)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun loadWeb(origin: String) {
        val w = WebView(this)
        web = w
        setContentView(w)
        w.settings.javaScriptEnabled = true
        w.settings.domStorageEnabled = true
        w.settings.mediaPlaybackRequiresUserGesture = false
        w.webChromeClient = WebChromeClient()
        w.webViewClient = object : WebViewClient() {
            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                if (request?.isForMainFrame == true) {
                    runOnUiThread { showSetup("Could not load the app from $origin") }
                }
            }
        }
        w.addJavascriptInterface(AuthBridge(this), "AndroidBridge")
        val openInbox = intent.getBooleanExtra("open_inbox", false)
        intent.removeExtra("open_inbox")
        w.loadUrl(if (openInbox) "$origin/#/inbox" else origin)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val v = web
                if (v != null && v.canGoBack()) v.goBack() else finish()
            }
        })
    }

    private fun requestBatteryException() {
        if (Build.VERSION.SDK_INT < 23) return
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
            if (!pm.isIgnoringBatteryOptimizations(packageName)) {
                val i = android.content.Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
                i.data = android.net.Uri.parse("package:$packageName")
                startActivity(i)
            }
        } catch (e: Exception) {}
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()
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
