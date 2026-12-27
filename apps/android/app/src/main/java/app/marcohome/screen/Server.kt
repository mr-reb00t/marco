package app.marcohome.screen

import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.URL
import java.util.concurrent.ExecutorCompletionService
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/** A Marco server that answered: where its screens are, and its version. */
data class Found(val home: Home, val version: String, val cloud: Boolean)

/** Small HTTP helpers and the search for a server on the home network. */
object Server {
    private const val MAX_HEALTH = 256 * 1024

    fun open(url: String, connectMs: Int, readMs: Int): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = connectMs
            readTimeout = readMs
            instanceFollowRedirects = false
            useCaches = false
        }

    /** Read a whole answer, at most [max] bytes. */
    fun InputStream.readUpTo(max: Int): ByteArray {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(16 * 1024)
        while (true) {
            val n = read(buf)
            if (n < 0) return out.toByteArray()
            out.write(buf, 0, n)
            if (out.size() > max) throw IOException("answer too large")
        }
    }

    /**
     * The Marco server at [home], or null when nothing answers or what answers is not Marco. A server whose screens
     * are at another address (Marco Cloud) says so, and that one is the home.
     */
    fun ask(home: Home, connectMs: Int = 4000, readMs: Int = 5000): Found? {
        var c: HttpURLConnection? = null
        return try {
            c = open("${home.origin}/api/health", connectMs, readMs)
            c.setRequestProperty("Accept", "application/json")
            if (c.responseCode != 200) null else read(home, String(c.inputStream.use { it.readUpTo(MAX_HEALTH) }))
        } catch (_: IOException) {
            null
        } catch (_: SecurityException) {
            null
        } finally {
            c?.disconnect()
        }
    }

    /** What GET /api/health says, or null when it is not Marco's. */
    fun read(home: Home, body: String): Found? = try {
        val j = JSONObject(body)
        val version = j.optString("version")
        if (!j.optBoolean("ok") || version.isEmpty() || !j.has("live")) null
        else {
            val elsewhere = if (home.path == Home.PAIR) Home.originOf(j.optString("displayOrigin").ifEmpty { null }) else null
            Found(if (elsewhere == null) home else Home(elsewhere), version.take(20), j.optString("edition") == "cloud")
        }
    } catch (_: JSONException) {
        null
    }

    /** The other addresses of the networks this device is on, its own neighbours (/24) only. */
    private fun neighbours(): List<String> {
        val out = LinkedHashSet<String>()
        val all = try {
            NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
        } catch (_: IOException) {
            emptyList()
        }
        for (n in all) {
            if (!n.isUp || n.isLoopback || n.isPointToPoint) continue
            for (a in n.inetAddresses) {
                if (a !is Inet4Address || !a.isSiteLocalAddress) continue
                val net = a.hostAddress!!.substringBeforeLast('.')
                for (i in 1..254) out.add("$net.$i")
            }
        }
        return out.take(254 * 3)
    }

    /**
     * Look for Marco servers on the home network: every neighbour on Marco's own port, and the names people give the
     * machine. [found] is called for each one, from another thread; [done] at the end. Returns what stops the search.
     */
    fun search(port: Int = Home.PORT, found: (Found) -> Unit, done: () -> Unit): () -> Unit {
        val stop = AtomicBoolean(false)
        val pool: ExecutorService = Executors.newFixedThreadPool(48)
        Thread {
            val jobs = ExecutorCompletionService<Found?>(pool)
            val hosts = neighbours() + listOf("marco", "marco.local")
            for (h in hosts) jobs.submit { if (stop.get()) null else ask(Home("http://$h:$port"), 700, 2500) }
            pool.shutdown()
            val seen = HashSet<String>()
            for (i in hosts.indices) {
                if (stop.get()) break
                val f = jobs.poll(8, TimeUnit.SECONDS)?.get() ?: continue
                if (seen.add(f.home.origin) && !stop.get()) found(f)
            }
            pool.shutdownNow()
            if (!stop.get()) done()
        }.apply { isDaemon = true }.start()
        return { stop.set(true) }
    }
}
