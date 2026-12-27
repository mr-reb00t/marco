package app.marcohome.screen

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import java.security.SecureRandom

/**
 * The screen: the server's own display page, full screen, in a WebView. The page does the pairing, the drawing and the
 * reconnecting; this keeps it there: the screen stays on, a page that could not load is asked for again, a renderer
 * that crashed or hangs is replaced, and the page cannot go anywhere but the server's display pages.
 */
class ScreenActivity : Activity() {
    private lateinit var root: FrameLayout
    private lateinit var note: View
    private lateinit var noteText: TextView
    private lateinit var menu: View
    private val main = Handler(Looper.getMainLooper())
    private var web: WebView? = null
    private var home: Home? = null

    /** What the page must say to be listened to (Bridge). */
    private val key = Base64.encodeToString(ByteArray(32).also { SecureRandom().nextBytes(it) }, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)

    /** The last load failed: the note covers the WebView's own error page. */
    private var failed = false
    private var tries = 0
    private val crashes = ArrayDeque<Long>()
    private var answeredAt = 0L
    private var resumed = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply { layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES }
        }
        // a wall tablet that restarts shows its screen without anybody unlocking it
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1 && marco.prefs.boot) setShowWhenLocked(true)
        setContentView(R.layout.screen)
        root = findViewById(R.id.root)
        note = findViewById(R.id.note)
        noteText = findViewById(R.id.note_text)
        menu = findViewById(R.id.menu)
        findViewById<View>(R.id.menu_back).setOnClickListener { showMenu(false) }
        findViewById<View>(R.id.menu_reload).setOnClickListener { showMenu(false); load() }
        findViewById<View>(R.id.menu_settings).setOnClickListener { showMenu(false); setup() }
        findViewById<View>(R.id.menu_exit).setOnClickListener { leave() }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).registerDefaultNetworkCallback(network)
        }
        main.postDelayed(watch, WATCH_MS)
    }

    override fun onStart() {
        super.onStart()
        val now = marco.prefs.home
        if (now == null) {
            setup()
            return finish()
        }
        if (now != home || web == null) {
            home = now
            marco.keeper.origin = now.origin
            replaceWeb()
        }
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        answeredAt = SystemClock.elapsedRealtime()
        web?.onResume()
        fullScreen()
    }

    override fun onPause() {
        resumed = false
        web?.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        main.removeCallbacksAndMessages(null)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            (getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).unregisterNetworkCallback(network)
        }
        dropWeb()
        super.onDestroy()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) fullScreen()
    }

    @Suppress("DEPRECATION")
    private fun fullScreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.apply {
                hide(WindowInsets.Type.systemBars())
                systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        }
    }

    // ------------------------------------------------------------------------------------------- the page

    @SuppressLint("SetJavaScriptEnabled")
    private fun newWeb(): WebView = WebView(this).apply {
        setBackgroundColor(Color.BLACK)
        overScrollMode = View.OVER_SCROLL_NEVER
        isVerticalScrollBarEnabled = false
        isHorizontalScrollBarEnabled = false
        isHapticFeedbackEnabled = false
        setOnLongClickListener { true } // no text selection on a wall
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = true
            textZoom = 100
            setSupportZoom(false)
            // new windows open here, where they are refused (shouldOverrideUrlLoading)
            setSupportMultipleWindows(false)
            allowFileAccess = false
            allowContentAccess = false
            setGeolocationEnabled(false)
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = "$userAgentString MarcoApp/${marco.version} (${marco.platform})"
        }
        webViewClient = Client()
        addJavascriptInterface(Bridge(), "MarcoApp")
    }

    /**
     * What the page may ask of the app: to forget what it keeps, nothing else. Every frame finds this, a web widget from
     * another site too, so it only listens to [key], which only the display's own page is given (introduce).
     */
    private inner class Bridge {
        @JavascriptInterface
        fun forget(what: String?, said: String?) {
            if (said == key && what != null) marco.keeper.forget(what)
        }
    }

    /**
     * Give the server's page the key (web/display/offline/keeper.ts waits for it). It runs in the page itself, never in a
     * frame, and a frame from another site cannot read a value of the page.
     */
    private fun introduce(view: WebView, url: String?) {
        if (view !== web || failed || Home.originOf(url) != home?.origin) return
        view.evaluateJavascript("window.marcoAppKey='$key';window.dispatchEvent(new Event('marco:app'))", null)
    }

    private inner class Client : WebViewClient() {
        private val home get() = this@ScreenActivity.home

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? = marco.keeper.answer(request)

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val u = request.url
            if (!request.isForMainFrame) return u.scheme != "http" && u.scheme != "https" && u.scheme != "about" && u.scheme != "data" && u.scheme != "blob"
            return Home.originOf(u.toString()) != home?.origin || !Home.isDisplay(u.path)
        }

        override fun onPageCommitVisible(view: WebView, url: String?) {
            if (view === web && !failed) {
                tries = 0
                showNote(null)
            }
            introduce(view, url)
        }

        override fun onPageFinished(view: WebView, url: String?) {
            // (Android 5 has no onPageCommitVisible)
            introduce(view, url)
            if (view === web && !failed) marco.keeper.refresh()
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame && view === web) retryLater(getString(R.string.no_server, home?.origin?.substringAfter("://")))
        }

        override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
            if (request.isForMainFrame && view === web && response.statusCode >= 500) retryLater(getString(R.string.no_server, home?.origin?.substringAfter("://")))
        }

        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
            handler.cancel()
            if (view === web && Home.originOf(error.url) == home?.origin) retryLater(getString(R.string.bad_certificate, home?.origin?.substringAfter("://")))
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            // the page's process died (out of memory, a graphics driver): the app goes on with a new one
            if (view === web) replaceWeb(afterCrash = true)
            return true
        }
    }

    private fun load() {
        val h = home ?: return
        main.removeCallbacks(retry)
        failed = false
        answeredAt = SystemClock.elapsedRealtime()
        web?.loadUrl(h.url)
    }

    private val retry = Runnable { load() }

    private fun retryLater(why: String) {
        failed = true
        showNote(why)
        val wait = minOf(5000L * (1 shl minOf(tries++, 3)), 30_000L)
        main.removeCallbacks(retry)
        main.postDelayed(retry, wait)
    }

    private fun dropWeb() {
        val w = web ?: return
        web = null
        (w.parent as? ViewGroup)?.removeView(w)
        w.destroy()
    }

    /** A new WebView with the page; one that keeps crashing gets a pause first. */
    private fun replaceWeb(afterCrash: Boolean = false) {
        dropWeb()
        main.removeCallbacks(create)
        val t = SystemClock.elapsedRealtime()
        if (afterCrash) crashes.addLast(t)
        while (crashes.isNotEmpty() && t - crashes.first() > 10 * 60_000) crashes.removeFirst()
        if (!afterCrash) return create.run()
        showNote(getString(R.string.starting))
        main.postDelayed(create, if (crashes.size > 3) 60_000 else 1500)
    }

    private val create = Runnable {
        val old = chromeVersion()
        if (old in 1 until MIN_CHROME) return@Runnable showNote(getString(R.string.old_webview, old, MIN_CHROME))
        if (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) WebView.setWebContentsDebuggingEnabled(true)
        val w = try {
            newWeb()
        } catch (e: Exception) {
            // Android is replacing the WebView right now, or there is none
            showNote(getString(R.string.no_webview))
            main.postDelayed({ if (web == null) replaceWeb() }, 30_000)
            return@Runnable
        }
        web = w
        root.addView(w, 0, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        w.requestFocus()
        load()
    }

    /** The version of the web engine on this device (0: it does not say). */
    private fun chromeVersion(): Int = try {
        Regex("Chrome/(\\d+)").find(WebSettings.getDefaultUserAgent(this))?.groupValues?.get(1)?.toIntOrNull() ?: 0
    } catch (_: Exception) {
        0
    }

    /** Every minute: a page that has not answered for a few minutes is hanging and is replaced. */
    private val watch = object : Runnable {
        override fun run() {
            val t = SystemClock.elapsedRealtime()
            val w = web
            if (resumed && w != null) {
                if (t - answeredAt > HANG_MS) replaceWeb(afterCrash = true)
                else w.evaluateJavascript("1") { answeredAt = SystemClock.elapsedRealtime() }
            } else answeredAt = t
            main.postDelayed(this, WATCH_MS)
        }
    }

    private val network = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(n: Network) {
            main.post { if (failed) load() }
        }
    }

    private fun showNote(text: String?) {
        noteText.text = text.orEmpty()
        note.visibility = if (text == null) View.GONE else View.VISIBLE
    }

    // ------------------------------------------------------------------------------------------- the remote

    override fun onKeyDown(code: Int, event: KeyEvent): Boolean {
        if (code == KeyEvent.KEYCODE_BACK) {
            // long press: onKeyLongPress
            event.startTracking()
            return true
        }
        if (code == KeyEvent.KEYCODE_MENU || code == KeyEvent.KEYCODE_SETTINGS) {
            showMenu(menu.visibility != View.VISIBLE)
            return true
        }
        return super.onKeyDown(code, event)
    }

    override fun onKeyLongPress(code: Int, event: KeyEvent): Boolean {
        if (code != KeyEvent.KEYCODE_BACK) return super.onKeyLongPress(code, event)
        leave()
        return true
    }

    override fun onKeyUp(code: Int, event: KeyEvent): Boolean {
        if (code != KeyEvent.KEYCODE_BACK) return super.onKeyUp(code, event)
        if (event.isTracking && !event.isCanceled) showMenu(menu.visibility != View.VISIBLE)
        return true
    }

    private val hideMenu = Runnable { showMenu(false) }

    override fun onUserInteraction() {
        if (menu.visibility == View.VISIBLE) armMenu()
    }

    private fun armMenu() {
        main.removeCallbacks(hideMenu)
        main.postDelayed(hideMenu, MENU_MS)
    }

    private fun showMenu(on: Boolean) {
        main.removeCallbacks(hideMenu)
        menu.visibility = if (on) View.VISIBLE else View.GONE
        if (on) {
            findViewById<View>(R.id.menu_back).requestFocus()
            armMenu()
        } else web?.requestFocus()
    }

    private fun setup() = startActivity(Intent(this, SetupActivity::class.java))

    private fun leave() {
        Toast.makeText(this, R.string.bye, Toast.LENGTH_SHORT).show()
        finishAndRemoveTask()
    }

    private companion object {
        /** The display needs this engine or a newer one. Seen working well on 95 and 106, the last of Android 5 and 6. */
        const val MIN_CHROME = 93
        const val WATCH_MS = 60_000L
        const val HANG_MS = 200_000L
        const val MENU_MS = 15_000L
    }
}
