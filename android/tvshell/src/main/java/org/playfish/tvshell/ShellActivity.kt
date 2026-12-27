// android/tvshell/src/main/java/org/playfish/tvshell/ShellActivity.kt
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The TV shell: an app's web app full screen on Android TV, driven with the remote.

package org.playfish.tvshell

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.KeyEvent
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/**
 * An app's web app (Playfish, Blofish), full screen, in its TV layout. The first time (and when
 * the page asks, "Change address"), it asks where the server is.
 *
 * The page talks to the app through window.<app.bridge> (changeServer, keepAwake, appVersion,
 * checkForUpdate, installUpdate: [Bridge]; an app's own adds more), and the app hands the remote's
 * Back to the page (window.fishBack(), libfish's lib/remote.ts), which closes a dialog or goes back
 * a page, and says when it's at Home (the app then closes). An intent's "path" extra opens that
 * page; the "debug" extra (over adb only) lets Chrome's developer tools connect.
 *
 * An app is a subclass that says what it is ([app]) and may add to the bridge ([bridge]), take
 * other intents to pages ([pathOf]) and say when the page is busy ([busy]: no update then).
 */
abstract class ShellActivity : Activity() {
    /** What the app is. */
    data class App(
        /** Its name, as shown ("Playfish"). */
        val name: String,
        /** Its bridge on the page's window, also added to the user agent with the version ("PlayfishTV"). */
        val bridge: String,
        /** Where it keeps the server's address (SharedPreferences' name). */
        val prefs: String,
        /** What answers on the server to say it's this app: a path, and something in the answer. */
        val checkPath: String,
        val checkMarker: String,
        /** An example address for the setup screen ("http://192.168.1.10:7980"). */
        val example: String,
        /** Its version (the app's BuildConfig). */
        val versionName: String,
        val versionCode: Int,
        /** Updates: the public GitHub repository ("owner/name"; empty: none) and the releases' tag before the version. */
        val updateRepo: String,
        val releaseTag: String,
    )

    abstract val app: App

    /** The page's bridge: [Bridge], or an app's own subclass with more. */
    open fun bridge(): Bridge = Bridge()

    /** Where in the web app an intent asks for (a page, "/…"), or null for Home. */
    open fun pathOf(intent: Intent?): String? = intent?.getStringExtra(PATH)?.takeIf { it.startsWith("/") }

    /** True while the page is busy (playing a video): updates aren't offered then. */
    open fun busy(): Boolean = false

    protected var web: WebView? = null
    private val prefs by lazy { getSharedPreferences(app.prefs, Context.MODE_PRIVATE) }
    private val updater by lazy { Updater(this, app) { busy() } }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Chrome's developer tools may connect (for measuring) only when started over adb with
        // `am start -n <package>/.MainActivity --ez debug true`: whoever can do that has the TV already.
        if (intent?.getBooleanExtra("debug", false) == true) WebView.setWebContentsDebuggingEnabled(true)
        val address = prefs.getString(ADDRESS, null)
        if (address == null) showSetup(null) else showApp(address, pathOf(intent))
    }

    /** Opened again while running (e.g. from the TV's home screen, or voice search). */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val address = prefs.getString(ADDRESS, null) ?: return
        val path = pathOf(intent) ?: return
        val w = web
        if (w == null) showApp(address, path) else w.loadUrl(address + path)
    }

    // ---------------------------------------------------------------- where the server is

    private fun showSetup(message: String?) {
        web?.destroy()
        web = null
        setContentView(R.layout.shell_setup)
        findViewById<ImageView>(R.id.logo).setImageResource(applicationInfo.icon)
        findViewById<TextView>(R.id.title).text = getString(R.string.shell_setup_title, app.name)
        findViewById<TextView>(R.id.hint).text = getString(R.string.shell_setup_hint, app.name)
        val field = findViewById<EditText>(R.id.address)
        val button = findViewById<Button>(R.id.connect)
        val note = findViewById<TextView>(R.id.message)
        field.hint = app.example
        field.setText(prefs.getString(ADDRESS, "http://"))
        field.setSelection(field.text.length)
        note.text = message ?: ""
        val connect = {
            val url = normalise(field.text.toString())
            button.isEnabled = false
            note.text = getString(R.string.shell_checking)
            thread {
                val problem = check(url)
                runOnUiThread {
                    button.isEnabled = true
                    if (problem == null) {
                        prefs.edit().putString(ADDRESS, url).apply()
                        showApp(url, null)
                    } else {
                        note.text = problem
                    }
                }
            }
        }
        button.setOnClickListener { connect() }
        field.setOnEditorActionListener { _, action, _ ->
            if (action == EditorInfo.IME_ACTION_GO || action == EditorInfo.IME_ACTION_DONE) {
                connect(); true
            } else false
        }
        field.requestFocus()
    }

    /** "192.168.1.10:7980" → "http://192.168.1.10:7980". */
    private fun normalise(input: String): String {
        var s = input.trim().trimEnd('/')
        if (!s.startsWith("http://") && !s.startsWith("https://")) s = "http://$s"
        return s
    }

    /** Null when the app answers at `url`; else what's wrong, to show. */
    private fun check(url: String): String? = try {
        val c = URL(url + app.checkPath).openConnection() as HttpURLConnection
        c.connectTimeout = 6000
        c.readTimeout = 6000
        val body = c.inputStream.bufferedReader().use { it.readText() }
        if (body.contains(app.checkMarker)) null else getString(R.string.shell_not_app, app.name, url)
    } catch (e: Exception) {
        getString(R.string.shell_unreachable, app.name, url, e.message ?: e.javaClass.simpleName)
    }

    // ---------------------------------------------------------------- the web app

    @SuppressLint("SetJavaScriptEnabled")
    private fun showApp(address: String, path: String?) {
        val w = WebView(this)
        web = w
        w.setBackgroundColor(getColor(R.color.shell_bg))
        w.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            // The web app turns on its TV layout for this.
            userAgentString = "$userAgentString ${app.bridge}/${app.versionName}"
        }
        w.addJavascriptInterface(bridge(), app.bridge)
        w.webChromeClient = WebChromeClient()
        w.webViewClient = object : WebViewClient() {
            // Links to the server stay in the app; others (e.g. "Watch on YouTube") open elsewhere.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val target = request.url
                if (target.host == Uri.parse(address).host) return false
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, target)); true
                } catch (e: Exception) {
                    true
                }
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) showError(address, error.description?.toString() ?: "")
            }
        }
        w.isFocusable = true
        w.isFocusableInTouchMode = true
        setContentView(w)
        w.requestFocus()
        w.loadUrl(address + (path ?: ""))
    }

    private fun showError(address: String, why: String) {
        web?.destroy()
        web = null
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(getColor(R.color.shell_bg))
            setPadding(48, 48, 48, 48)
        }
        fun text(s: String, size: Float, color: Int) = TextView(this).apply {
            this.text = s
            textSize = size
            setTextColor(color)
            gravity = Gravity.CENTER
            setPadding(0, 8, 0, 8)
        }
        box.addView(text(getString(R.string.shell_error_title, app.name), 30f, getColor(R.color.shell_text)))
        box.addView(text("$address\n$why", 18f, getColor(R.color.shell_muted)))
        val retry = Button(this).apply { text = getString(R.string.shell_retry); setOnClickListener { showApp(address, null) } }
        val change = Button(this).apply { text = getString(R.string.shell_change_server); setOnClickListener { showSetup(null) } }
        box.addView(retry)
        box.addView(change)
        setContentView(box)
        retry.requestFocus()
    }

    /** What the page may ask of the app (an app's own subclass adds more). */
    open inner class Bridge {
        /** Asks again where the server is. */
        @JavascriptInterface
        fun changeServer() = runOnUiThread { showSetup(null) }

        /** Keeps the screen on while a video plays (and lets it sleep otherwise). */
        @JavascriptInterface
        fun keepAwake(on: Boolean) = runOnUiThread {
            if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }

        /** This app's version ("0.4.0"), for the page's About. */
        @JavascriptInterface
        fun appVersion(): String = app.versionName

        /** Looks for an update now, and says what it found. */
        @JavascriptInterface
        fun checkForUpdate() = runOnUiThread { updater.check(quiet = false) }

        /** The page's About → UPDATE: downloads the newest release and hands it to Android's installer. */
        @JavascriptInterface
        fun installUpdate() = runOnUiThread { updater.installNow() }
    }

    // ---------------------------------------------------------------- the remote

    @Deprecated("Back is handed to the page")
    override fun onBackPressed() {
        val w = web
        if (w == null) {
            @Suppress("DEPRECATION")
            super.onBackPressed()
            return
        }
        // The page decides: false means it's at Home, so the app closes. (window.playfishBack: a
        // Playfish page from before libfish's remote.)
        w.evaluateJavascript(
            "(window.fishBack ? window.fishBack() : window.playfishBack ? window.playfishBack() : (history.length > 1 ? (history.back(), true) : false))",
        ) { handled ->
            if (handled != "true") finish()
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        // Back reaches onBackPressed; everything else (arrows, OK, media keys) goes to the page.
        if (event.keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP && web != null) {
            @Suppress("DEPRECATION")
            onBackPressed()
            return true
        }
        if (event.keyCode == KeyEvent.KEYCODE_BACK && web != null) return true
        return super.dispatchKeyEvent(event)
    }

    override fun onPause() {
        super.onPause()
        web?.onPause()
    }

    override fun onResume() {
        super.onResume()
        web?.onResume()
        if (web != null) updater.daily()
    }

    override fun onDestroy() {
        updater.close()
        web?.destroy()
        super.onDestroy()
    }

    companion object {
        private const val ADDRESS = "address"
        /** The intent extra with a page to open ("/movie/12"). */
        const val PATH = "path"
    }
}
