package app.marcohome.screen

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.WebStorage
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import java.util.concurrent.Executors

/**
 * Choosing the server: the ones found on the home network, an address typed in, or Marco Cloud; and whether the screen
 * opens when the device turns on. Everything can be reached with the arrows of a remote. The pairing is the next page:
 * the server's own, with its code (Home.PAIR).
 */
class SetupActivity : Activity() {
    private lateinit var list: LinearLayout
    private lateinit var searching: TextView
    private lateinit var again: Button
    private lateinit var address: EditText
    private lateinit var connect: Button
    private lateinit var cloud: Button
    private lateinit var problem: TextView
    private lateinit var boot: CheckBox
    private lateinit var bootHelp: TextView
    private val work = Executors.newSingleThreadExecutor()
    private var stopSearch: (() -> Unit)? = null
    private var searched = false

    /** The boot box was ticked and Android's own permission page was opened for it. */
    private var asked = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.setup)
        if (resources.configuration.screenWidthDp >= 720) {
            // a TV or a tablet on its side: the two halves next to each other
            findViewById<LinearLayout>(R.id.columns).orientation = LinearLayout.HORIZONTAL
            for (id in intArrayOf(R.id.column_a, R.id.column_b)) {
                findViewById<View>(id).layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }
        }
        list = findViewById(R.id.found)
        searching = findViewById(R.id.searching)
        again = findViewById(R.id.again)
        address = findViewById(R.id.address)
        connect = findViewById(R.id.connect)
        cloud = findViewById(R.id.cloud)
        problem = findViewById(R.id.problem)
        boot = findViewById(R.id.boot)
        bootHelp = findViewById(R.id.boot_help)

        val home = marco.prefs.home
        findViewById<View>(R.id.back).apply {
            visibility = if (home == null) View.GONE else View.VISIBLE
            setOnClickListener { finish() }
        }
        if (home != null) {
            address.setText(home.origin)
            findViewById<TextView>(R.id.lead).text = getString(R.string.setup_now, home.origin.substringAfter("://"))
        }
        again.setOnClickListener { search() }
        connect.setOnClickListener { useTyped() }
        address.setOnEditorActionListener { _, action, event ->
            val enter = event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN
            if (action == EditorInfo.IME_ACTION_GO || action == EditorInfo.IME_ACTION_DONE || enter) {
                useTyped()
                true
            } else false
        }
        cloud.setOnClickListener { use(listOf(Home(Home.CLOUD)), "Marco Cloud") }
        boot.isChecked = marco.prefs.boot && BootReceiver.mayOpen(this)
        boot.setOnClickListener { setBoot(boot.isChecked) }
    }

    override fun onResume() {
        super.onResume()
        if (!searched) search()
        if (asked) {
            asked = false
            val may = BootReceiver.mayOpen(this)
            marco.prefs.boot = may
            boot.isChecked = may
            showBootHelp(!may)
        }
    }

    override fun onDestroy() {
        stopSearch?.invoke()
        work.shutdownNow()
        super.onDestroy()
    }

    // ------------------------------------------------------------------------------------------- the server

    private fun search() {
        searched = true
        stopSearch?.invoke()
        list.removeAllViews()
        searching.setText(R.string.searching)
        again.visibility = View.GONE
        stopSearch = Server.search(found = { f -> runOnUiThread { if (!isDestroyed) add(f) } }, done = {
            runOnUiThread {
                if (isDestroyed) return@runOnUiThread
                searching.setText(if (list.childCount == 0) R.string.none_found else R.string.found)
                again.visibility = View.VISIBLE
            }
        })
    }

    private fun add(f: Found) {
        val b = layoutInflater.inflate(R.layout.found, list, false) as Button
        b.text = getString(R.string.found_row, f.home.origin.substringAfter("://"), f.version)
        b.setOnClickListener { save(f) }
        list.addView(b)
        searching.setText(R.string.found)
        // the usual house has one server: OK on the remote takes it (unless somebody is typing already)
        val at = currentFocus
        if (list.childCount == 1 && (at == null || at === boot || (at === address && address.text.isEmpty()))) b.requestFocus()
    }

    private fun useTyped() {
        val typed = address.text.toString()
        val homes = Home.candidates(typed)
        if (homes.isEmpty()) say(getString(R.string.bad_address)) else use(homes, typed.trim())
    }

    private fun use(homes: List<Home>, name: String) {
        (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(address.windowToken, 0)
        // (a control that is switched off loses the focus: it gets it back below)
        val at = currentFocus
        busy(true)
        say(getString(R.string.connecting, name), bad = false)
        work.execute {
            val f = homes.firstNotNullOfOrNull { Server.ask(it) }
            runOnUiThread {
                if (isDestroyed) return@runOnUiThread
                busy(false)
                if (f != null) return@runOnUiThread save(f)
                val onlyHttps = "://" !in name && homes.all { it.origin.startsWith("https:") && it.origin != Home.CLOUD }
                say(getString(if (onlyHttps) R.string.no_https else R.string.no_answer, name))
                at?.requestFocus()
            }
        }
    }

    private fun save(f: Found) {
        val before = marco.prefs.home
        if (before != null && before.origin != f.home.origin) {
            // another server: this device's pairing, data and files of the old one go
            marco.keeper.forget("all")
            WebStorage.getInstance().deleteAllData()
            CookieManager.getInstance().removeAllCookies(null)
        }
        marco.prefs.home = f.home
        startActivity(Intent(this, ScreenActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP))
        finish()
    }

    private fun busy(on: Boolean) {
        for (v in listOf<View>(connect, cloud, address)) v.isEnabled = !on
        for (i in 0 until list.childCount) list.getChildAt(i).isEnabled = !on
    }

    private fun say(text: String, bad: Boolean = true) {
        problem.text = text
        problem.setTextColor(getColorOf(if (bad) R.color.bad else R.color.soft))
        problem.visibility = View.VISIBLE
    }

    @Suppress("DEPRECATION")
    private fun getColorOf(id: Int): Int = resources.getColor(id)

    // ------------------------------------------------------------------------------------------- start with the device

    private fun setBoot(on: Boolean) {
        if (!on || BootReceiver.mayOpen(this)) {
            marco.prefs.boot = on
            return showBootHelp(false)
        }
        // Android's own page for "display over other apps"; some TVs have none
        try {
            asked = true
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        } catch (_: ActivityNotFoundException) {
            asked = false
            boot.isChecked = false
            showBootHelp(true)
        }
    }

    private fun showBootHelp(on: Boolean) {
        bootHelp.text = if (on) getString(R.string.boot_help, "adb shell appops set $packageName SYSTEM_ALERT_WINDOW allow") else ""
        bootHelp.visibility = if (on) View.VISIBLE else View.GONE
    }
}
