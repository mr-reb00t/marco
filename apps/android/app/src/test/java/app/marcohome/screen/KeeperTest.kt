package app.marcohome.screen

import com.sun.net.httpserver.HttpServer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.net.InetAddress
import java.net.InetSocketAddress

/** What is kept for a start without the server, against a small server on this machine. */
class KeeperTest {
    @get:Rule val tmp = TemporaryFolder()

    private class Answer(val status: Int = 200, val type: String = "text/plain", val cache: String = "no-store", val body: ByteArray = ByteArray(0), val says: Long? = null)

    private val site = HashMap<String, Answer>()
    private lateinit var server: HttpServer
    private val origin get() = "http://127.0.0.1:${server.address.port}"

    @Before fun start() {
        server = HttpServer.create(InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 0)
        server.createContext("/") { x ->
            val a = site[x.requestURI.path] ?: Answer(404)
            x.responseHeaders.add("Content-Type", a.type)
            x.responseHeaders.add("Cache-Control", a.cache)
            // `says`: a longer answer than what comes (the connection was cut)
            x.sendResponseHeaders(a.status, a.says ?: if (a.body.isEmpty()) -1 else a.body.size.toLong())
            try {
                x.responseBody.write(a.body)
            } finally {
                x.close()
            }
        }
        server.start()
    }

    @After fun stop() = server.stop(0)

    private fun publish(build: String, vararg files: String) {
        site.clear()
        val list = files.joinToString(",") { "\"/assets/$it\"" }
        site["/offline.json"] = Answer(body = """{"v":1,"build":"$build","entry":"/assets/${files[0]}","page":"/pair","files":[$list]}""".toByteArray())
        site["/pair"] = Answer(type = "text/html", body = "<script src=\"/assets/${files[0]}\"></script>".toByteArray())
        for (f in files) site["/assets/$f"] = Answer(body = "$build $f".toByteArray())
    }

    private fun kept(dir: File) = dir.walk().filter { it.isFile }.map { it.name }.sorted().toList()

    @Test fun `a version is kept whole, and a new one takes its place`() {
        val dir = tmp.root.resolve("shell")
        val shell = Shell(dir)
        publish("aaaaaaaa", "display-1.js", "inter.woff2")
        shell.refresh(origin) { true }
        assertEquals(listOf("display-1.js", "inter.woff2", "page.json"), kept(dir))
        publish("bbbbbbbb", "display-2.js")
        shell.refresh(origin) { true }
        assertEquals(listOf("display-2.js", "page.json"), kept(dir))
    }

    @Test fun `half a version is not kept, and the one before stays`() {
        val dir = tmp.root.resolve("shell")
        val shell = Shell(dir)
        publish("aaaaaaaa", "display-1.js")
        shell.refresh(origin) { true }
        val before = kept(dir)
        publish("bbbbbbbb", "display-2.js", "inter.woff2")
        site.remove("/assets/inter.woff2")
        shell.refresh(origin) { true }
        assertEquals(before, kept(dir))
        // the page belongs to yet another version (the server was updated in between)
        publish("cccccccc", "display-3.js")
        site["/pair"] = Answer(body = "<script src=\"/assets/display-4.js\"></script>".toByteArray())
        shell.refresh(origin) { true }
        assertEquals(before, kept(dir))
        // told to forget while it was at it
        publish("dddddddd", "display-5.js")
        shell.refresh(origin) { false }
        assertEquals(before, kept(dir))
    }

    @Test fun `a server without the list leaves nothing kept, one that is down changes nothing`() {
        val dir = tmp.root.resolve("shell")
        val shell = Shell(dir)
        publish("aaaaaaaa", "display-1.js")
        shell.refresh(origin) { true }
        site["/offline.json"] = Answer(503)
        shell.refresh(origin) { true }
        assertEquals(2, kept(dir).size)
        site.remove("/offline.json")
        shell.refresh(origin) { true }
        assertEquals(emptyList<String>(), kept(dir))
    }

    @Test fun `a list that names anything but plain files of assets is refused`() {
        val dir = tmp.root.resolve("shell")
        publish("aaaaaaaa", "display-1.js")
        site["/offline.json"] = Answer(body = """{"v":1,"build":"aaaaaaaa","entry":"x","files":["/assets/display-1.js","/assets/../../../prefs.xml"]}""".toByteArray())
        Shell(dir).refresh(origin) { true }
        assertEquals(emptyList<String>(), kept(dir))
        assertEquals("display-BBkoJzj_.js", Shell.nameOf("/assets/display-BBkoJzj_.js"))
        for (p in listOf("/assets/../../prefs.xml", "/assets/a/b.js", "/assets/.hidden", "/admin/index.html", "assets/a.js", "/assets/", "/assets/a.js.part", "/assets/%2e%2e")) {
            assertNull(p, Shell.nameOf(p))
        }
    }

    private var clock = 1_000_000_000_000L
    private val photos by lazy { Photos(tmp.root.resolve("photos")) { clock } }
    private fun load(path: String, wanted: Boolean = true): ByteArray? = try {
        photos.keeping(path, Server.open(origin + path, 2000, 2000)) { wanted }.use { it.readBytes() }
    } catch (_: java.io.IOException) {
        null
    }

    @Test fun `a photo is kept as it is, fresh for as long as the server said`() {
        val body = ByteArray(5000) { it.toByte() }
        site["/a.jpg"] = Answer(type = "image/jpeg", cache = "private, max-age=60", body = body)
        assertArrayEquals(body, load("/a.jpg"))
        val k = photos.get("/a.jpg")!!
        assertEquals("image/jpeg", k.type)
        assertTrue(k.fresh)
        assertArrayEquals(body, k.open().use { it.readBytes() })
        clock += 61_000
        assertFalse(photos.get("/a.jpg")!!.fresh)
        photos.clear()
        assertNull(photos.get("/a.jpg"))
    }

    @Test fun `what may not be kept, is no photo or did not come whole is not kept`() {
        val body = ByteArray(5000) { 1 }
        site["/private.jpg"] = Answer(type = "image/jpeg", cache = "private, no-store", body = body)
        site["/page.jpg"] = Answer(type = "text/html", cache = "max-age=60", body = body)
        site["/cut.jpg"] = Answer(type = "image/jpeg", cache = "max-age=60", body = body, says = 9000)
        site["/late.jpg"] = Answer(type = "image/jpeg", cache = "max-age=60", body = body)
        assertNotNull(load("/private.jpg"))
        assertNotNull(load("/page.jpg"))
        load("/cut.jpg")
        load("/late.jpg", wanted = false)
        for (p in listOf("/private.jpg", "/page.jpg", "/cut.jpg", "/late.jpg")) assertNull(p, photos.get(p))
        assertEquals(emptyList<String>(), kept(tmp.root))
    }

    @Test fun `only so many photos are kept, the ones shown last`() {
        for (i in 1..85) {
            site["/$i.jpg"] = Answer(type = "image/jpeg", cache = "max-age=60", body = ByteArray(10) { 1 })
            load("/$i.jpg")
            // file times have a resolution of their own: set apart by hand
            tmp.root.resolve("photos").resolve(Keeper.sha256("/$i.jpg")).setLastModified(clock + i * 10_000L)
        }
        site["/last.jpg"] = Answer(type = "image/jpeg", cache = "max-age=60", body = ByteArray(10) { 1 })
        load("/last.jpg")
        assertEquals(80, kept(tmp.root).size)
        assertNull(photos.get("/1.jpg"))
        assertNotNull(photos.get("/85.jpg"))
    }

    @Test fun `being told to forget again and again is one piece of work, and all of it is done`() {
        val files = tmp.root.resolve("files")
        val pictures = tmp.root.resolve("pictures")
        val work = ArrayDeque<Runnable>()
        val keeper = Keeper(files, pictures, work = { work.add(it) })
        fun keep() = listOf(files, pictures).forEach { it.mkdirs(); it.resolve("a").writeText("a") }
        keep()
        keeper.forget("photos")
        repeat(1000) { keeper.forget("all") }
        repeat(1000) { keeper.forget("photos") }
        assertEquals(1, work.size)
        work.removeFirst().run()
        assertEquals(emptyList<String>(), kept(files) + kept(pictures))
        // and it listens again
        keep()
        keeper.forget("photos")
        work.removeFirst().run()
        assertEquals(listOf("a"), kept(files) + kept(pictures))
        assertTrue(files.exists())
    }

    @Test fun `a photo is kept under its address without the key`() {
        val k = "k=md_0123456789"
        assertEquals("/media/photos/a.jpg?v=1", Keeper.photoKey("/media/photos/a.jpg", "v=1&$k"))
        assertEquals("/media/photos/a.jpg?v=1", Keeper.photoKey("/media/photos/a.jpg", "$k&v=1"))
        assertEquals("/media/avatars/m1", Keeper.photoKey("/media/avatars/m1", k))
        assertEquals("/media/photos/a.jpg?v=1", Keeper.photoKey("/media/photos/a.jpg", "v=1&screen=living&via=loop"))
        assertEquals("/media/avatars/m1", Keeper.photoKey("/media/avatars/m1", null))
    }

    @Test fun `only what says it is Marco is one, and the cloud says where its screens are`() {
        val home = Home("http://10.0.0.5:3000")
        assertEquals(Found(home, "0.70.0", false), Server.read(home, """{"ok":true,"version":"0.70.0","live":"sse","edition":"self-hosted"}"""))
        assertEquals("https://screens.example/pair", Server.read(Home(Home.CLOUD), """{"ok":true,"version":"0.70.0","live":"poll","edition":"cloud","displayOrigin":"https://screens.example/"}""")!!.home.url)
        for (s in listOf("", "<html>", "{}", """{"ok":true}""", """{"ok":true,"version":"1"}""", "[1]")) assertNull(s, Server.read(home, s))
        // an address that is not http never becomes the home
        assertEquals(home, Server.read(home, """{"ok":true,"version":"1","live":"sse","displayOrigin":"file:///x"}""")!!.home)
    }
}
