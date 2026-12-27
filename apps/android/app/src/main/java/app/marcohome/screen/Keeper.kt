package app.marcohome.screen

import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.security.MessageDigest
import java.util.concurrent.Executor
import java.util.concurrent.Executors

/**
 * Lets the screen start while the server is down. A browser needs a service worker for that, and browsers allow one
 * only on https; this app puts the same thing between the WebView and the network, so it also works with a server on
 * plain http at home (apps/android/README.md says why this way).
 *
 * With the server there, the page comes from the server as in any browser. What is kept, in the app's private
 * storage: the display's own files of the server's current version (GET /offline.json lists them; public files, the
 * page without any data) and the photos the screen showed last, up to a limit. The page keeps its data itself, in the
 * WebView's storage. The page asks for all of it to be forgotten when the screen's access is gone, and for the photos
 * when private mode begins (web/display/offline/keeper.ts).
 */
class Keeper(
    shellDir: File,
    photoDir: File,
    private val work: Executor = Executors.newSingleThreadExecutor { Thread(it, "keeper").apply { isDaemon = true } },
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val shell = Shell(shellDir)
    private val photos = Photos(photoDir, now)

    @Volatile var origin = ""
    @Volatile private var downUntil = 0L

    /** Bumped by forget(): what was on its way before then is not kept. */
    @Volatile private var generation = 0

    /** WebViewClient.shouldInterceptRequest: the kept answer, or null for the network's own. */
    fun answer(req: WebResourceRequest): WebResourceResponse? {
        val u = req.url
        if (req.method != "GET" || Home.originOf(u.toString()) != origin || req.requestHeaders.keys.any { it.equals("range", true) }) return null
        val path = u.encodedPath ?: "/"
        if (req.isForMainFrame) return if (Home.isDisplay(path) && !serverThere()) shell.page(origin) else null
        // the name of a file says its content: a kept one is the file the server has
        shell.file(origin, path)?.let { return it }
        return if (PHOTO.matches(path)) photo(u) else null
    }

    /** Ask the server whether it is there (from a background thread, a few seconds at most). */
    fun serverThere(): Boolean {
        val there = Server.ask(Home(origin), 4000, 4000) != null
        downUntil = if (there) 0 else now() + DOWN_MS
        return there
    }

    /** The server's page is up: keep this version's files if they are not kept yet. */
    fun refresh() {
        val from = origin
        val gen = generation
        work.execute { if (from.isNotEmpty() && gen == generation) shell.refresh(from) { gen == generation } }
    }

    /** What is still to be forgotten ("all" has the photos in it): calls that come before it is done are one. */
    private var forgetting: String? = null

    fun forget(what: String) {
        if (what != "all" && what != "photos") return
        val waiting = synchronized(work) {
            generation++
            (forgetting != null).also { if (forgetting != "all") forgetting = what }
        }
        if (!waiting) work.execute {
            val all = synchronized(work) { (forgetting == "all").also { forgetting = null } }
            photos.clear()
            if (all) shell.clear()
        }
    }

    private fun photo(u: Uri): WebResourceResponse {
        val key = photoKey(u.encodedPath ?: "", u.encodedQuery)
        val kept = photos.get(origin + key)
        val body: InputStream = when {
            kept != null && kept.fresh -> kept.open()
            now() < downUntil -> kept?.open() ?: return WebResourceResponse("text/plain", "utf-8", 504, "Offline", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            // opened when it is read, so a slow server never holds up the other requests
            else -> LazyStream { fromNetwork(u.toString(), origin + key, kept) }
        }
        return WebResourceResponse(kept?.type ?: "image/jpeg", null, 200, "OK", mapOf("Cache-Control" to "no-store"), body)
    }

    private fun fromNetwork(url: String, key: String, kept: Photos.Kept?): InputStream {
        val gen = generation
        val c = Server.open(url, 5000, 20_000)
        val status = try {
            c.responseCode
        } catch (e: IOException) {
            c.disconnect()
            downUntil = now() + DOWN_MS
            return kept?.open() ?: throw e
        }
        if (status == 200) return photos.keeping(key, c) { gen == generation }
        c.disconnect()
        // the server says no: nothing it let this device see before stays here
        if (status == HttpURLConnection.HTTP_UNAUTHORIZED || status == HttpURLConnection.HTTP_FORBIDDEN) forget("photos")
        else if (status >= 500 && kept != null) return kept.open()
        throw IOException("HTTP $status")
    }

    companion object {
        /** After the server did not answer, kept photos are used without asking it again for this long. */
        private const val DOWN_MS = 20_000L
        private val PHOTO = Regex("^/media/(?:photos|immich|folders|avatars|mealie)/[^/]+$")

        /** Who asks for a photo: the key, or in open mode the screen. */
        private val ASKER = Regex("^(?:k|screen|via)=")

        /** The name a photo is kept under: its address without who asks for it. */
        fun photoKey(path: String, query: String?): String {
            val q = query.orEmpty().split('&').filter { it.isNotEmpty() && !ASKER.containsMatchIn(it) }.joinToString("&")
            return if (q.isEmpty()) path else "$path?$q"
        }

        fun sha256(s: String): String =
            MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
    }
}

/** The display's own files of one version of one server. */
class Shell(private val dir: File) {
    /** What is kept: "<sha256(origin)>/<build>/", complete once it has "page.json". */
    private fun homeOf(origin: String) = dir.resolve(Keeper.sha256(origin).take(16))
    private fun current(origin: String): File? = homeOf(origin).listFiles()?.firstOrNull { it.resolve(PAGE).isFile }

    fun page(origin: String): WebResourceResponse? {
        val f = current(origin)?.resolve(PAGE) ?: return null
        return try {
            val j = JSONObject(f.readText())
            val headers = HashMap<String, String>()
            for (k in PAGE_HEADERS) j.optString(k).takeIf { it.isNotEmpty() }?.let { headers[k] = it }
            headers["Cache-Control"] = "no-store"
            WebResourceResponse("text/html", "utf-8", 200, "OK", headers, j.getString("html").byteInputStream())
        } catch (_: Exception) {
            f.delete()
            null
        }
    }

    fun file(origin: String, path: String): WebResourceResponse? {
        val name = nameOf(path) ?: return null
        val f = current(origin)?.resolve(name)?.takeIf { it.isFile } ?: return null
        return try {
            WebResourceResponse(typeOf(name), null, 200, "OK", mapOf("Cache-Control" to "no-store"), FileInputStream(f))
        } catch (_: IOException) {
            null
        }
    }

    /**
     * Keep the version the server has now: all of its files or nothing, then the older ones go. A server that has no
     * list (an older Marco, MARCO_OFFLINE=0) leaves nothing kept here.
     */
    fun refresh(origin: String, wanted: () -> Boolean) {
        val home = homeOf(origin)
        try {
            val (status, text) = get("$origin/offline.json", 256 * 1024)
            if (status == 404 || status == 410) return clear()
            if (status != 200) return
            val j = JSONObject(String(text))
            val build = j.optString("build")
            val files = j.getJSONArray("files")
            if (j.optInt("v") != 1 || !BUILD.matches(build) || files.length() > MAX_FILES) return
            val to = home.resolve(build)
            if (to.resolve(PAGE).isFile) return
            to.mkdirs()
            var left = MAX_BYTES
            for (i in 0 until files.length()) {
                if (!wanted()) return drop(to)
                val path = files.getString(i)
                val name = nameOf(path) ?: return drop(to)
                val f = to.resolve(name)
                if (f.isFile) continue
                val (s, body) = get(origin + path, left)
                if (s != 200) return drop(to)
                left -= body.size
                val tmp = to.resolve("$name.part")
                tmp.writeBytes(body)
                if (!tmp.renameTo(f)) return drop(to)
            }
            val c = Server.open(origin + Home.PAIR, 5000, 10_000)
            val page = JSONObject()
            try {
                if (c.responseCode != 200) return drop(to)
                val html = String(c.inputStream.use { with(Server) { it.readUpTo(1024 * 1024) } })
                // another version went on the server meanwhile: the next page load keeps that one
                if (!html.contains(j.getString("entry"))) return drop(to)
                page.put("html", html)
                for (k in PAGE_HEADERS) c.getHeaderField(k)?.let { page.put(k, it) }
            } finally {
                c.disconnect()
            }
            if (!wanted()) return drop(to)
            to.resolve(PAGE).writeText(page.toString())
            for (other in home.listFiles().orEmpty()) if (other != to) other.deleteRecursively()
            for (other in dir.listFiles().orEmpty()) if (other != home) other.deleteRecursively()
        } catch (_: Exception) {
            // not there, no room, or not the answer it should be: what was kept stays as it was
        }
    }

    fun clear() {
        dir.deleteRecursively()
    }

    private fun drop(half: File) {
        half.deleteRecursively()
    }

    private fun get(url: String, max: Int): Pair<Int, ByteArray> {
        val c = Server.open(url, 5000, 20_000)
        try {
            val status = c.responseCode
            return status to if (status == 200) c.inputStream.use { with(Server) { it.readUpTo(max) } } else ByteArray(0)
        } finally {
            c.disconnect()
        }
    }

    companion object {
        private const val PAGE = "page.json"
        private const val MAX_FILES = 400
        private const val MAX_BYTES = 40 * 1024 * 1024
        private val BUILD = Regex("^[0-9a-f]{8,64}$")
        private val ASSET = Regex("^/assets/([A-Za-z0-9_][A-Za-z0-9._-]{0,120})$")
        private val PAGE_HEADERS = listOf("Content-Security-Policy", "Referrer-Policy", "X-Content-Type-Options", "X-Frame-Options")

        /** The file name an asset is kept under, or null for anything that is not a plain file of /assets/. */
        fun nameOf(path: String): String? = ASSET.matchEntire(path)?.groupValues?.get(1)?.takeIf { !it.endsWith(".part") }

        fun typeOf(name: String): String = when (name.substringAfterLast('.')) {
            "js" -> "text/javascript"
            "css" -> "text/css"
            "woff2" -> "font/woff2"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "json" -> "application/json"
            else -> "application/octet-stream"
        }
    }
}

/** The photos shown last. One file each: a line of JSON (type, until when it is fresh), then the photo. */
class Photos(private val dir: File, private val now: () -> Long) {
    class Kept(private val file: File, private val skip: Long, val type: String, val fresh: Boolean) {
        fun open(): InputStream = FileInputStream(file).also { it.channel.position(skip) }
    }

    fun get(key: String): Kept? {
        val f = dir.resolve(Keeper.sha256(key))
        if (!f.isFile) return null
        return try {
            FileInputStream(f).use { s ->
                val head = StringBuilder()
                while (true) {
                    val b = s.read()
                    if (b < 0 || head.length > 400) throw IOException("bad file")
                    if (b == '\n'.code) break
                    head.append(b.toChar())
                }
                val j = JSONObject(head.toString())
                f.setLastModified(now())
                Kept(f, head.length + 1L, j.getString("type"), now() < j.getLong("until"))
            }
        } catch (_: Exception) {
            f.delete()
            null
        }
    }

    /** The answer of [c] as it comes, kept once it was read to its end if the server allows that. */
    fun keeping(key: String, c: HttpURLConnection, wanted: () -> Boolean): InputStream {
        val type = c.contentType?.substringBefore(';')?.trim().orEmpty()
        val cc = c.getHeaderField("Cache-Control").orEmpty().lowercase()
        val body = c.inputStream
        if (!type.startsWith("image/") || "no-store" in cc || c.contentLength > MAX_ONE) return body
        val maxAge = Regex("max-age=(\\d{1,9})").find(cc)?.groupValues?.get(1)?.toLong() ?: 0
        val tmp: File
        val out: FileOutputStream
        try {
            dir.mkdirs()
            tmp = File.createTempFile("new", ".part", dir)
            out = FileOutputStream(tmp)
            out.write((JSONObject().put("type", type).put("until", now() + maxAge * 1000).toString() + "\n").toByteArray())
        } catch (_: IOException) {
            return body
        }
        return object : InputStream() {
            private var size = 0L
            private var bad = false
            private var ended = false
            private val one = ByteArray(1)

            override fun read(): Int = if (read(one, 0, 1) < 0) -1 else one[0].toInt() and 0xff

            override fun read(b: ByteArray, off: Int, len: Int): Int {
                val n = body.read(b, off, len)
                if (n < 0) end(true)
                else if (!bad) try {
                    size += n
                    if (size > MAX_ONE) bad = true else out.write(b, off, n)
                } catch (_: IOException) {
                    bad = true
                }
                return n
            }

            override fun available(): Int = body.available()

            override fun close() {
                end(false)
                body.close()
                c.disconnect()
            }

            private fun end(whole: Boolean) {
                if (ended) return
                ended = true
                try {
                    out.close()
                } catch (_: IOException) {
                    bad = true
                }
                if (whole && !bad && wanted() && (c.contentLength < 0 || size == c.contentLength.toLong()) && tmp.renameTo(dir.resolve(Keeper.sha256(key)))) trim()
                else tmp.delete()
            }
        }
    }

    /** The ones shown longest ago go first. */
    @Synchronized
    private fun trim() {
        var total = 0L
        dir.listFiles().orEmpty().filter { !it.name.endsWith(".part") }.sortedByDescending { it.lastModified() }.forEachIndexed { i, f ->
            total += f.length()
            if (i >= MAX_FILES || total > MAX_ALL) f.delete()
        }
    }

    fun clear() {
        dir.deleteRecursively()
    }

    companion object {
        private const val MAX_FILES = 80
        private const val MAX_ONE = 10 * 1024 * 1024
        private const val MAX_ALL = 80L * 1024 * 1024
    }
}

/** A stream that is opened when it is first read. */
class LazyStream(private val opener: () -> InputStream) : InputStream() {
    private var s: InputStream? = null
    private fun stream(): InputStream = s ?: opener().also { s = it }
    override fun read(): Int = stream().read()
    override fun read(b: ByteArray, off: Int, len: Int): Int = stream().read(b, off, len)
    override fun available(): Int = s?.available() ?: 0
    override fun close() {
        s?.close()
    }
}
