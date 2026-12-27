package app.marcohome.screen

import android.content.Context

/** What was set up on this device. The pairing itself is the page's: it lives in the WebView's own storage. */
class Prefs(context: Context) {
    private val p = context.getSharedPreferences("marco", Context.MODE_PRIVATE)

    /** The server and the page this device shows, or null before the set-up. */
    var home: Home?
        get() = p.getString("origin", null)?.let { Home(it, p.getString("path", null) ?: Home.PAIR) }
        set(v) = p.edit().putString("origin", v?.origin).putString("path", v?.path).apply()

    /** Open when the device turns on. */
    var boot: Boolean
        get() = p.getBoolean("boot", false)
        set(v) = p.edit().putBoolean("boot", v).apply()
}
