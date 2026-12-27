package app.marcohome.screen

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HomeTest {
    private fun urls(s: String) = Home.candidates(s).map { it.url }

    @Test fun `a home address without a port tries Marco's own port first`() {
        assertEquals(listOf("http://192.168.1.20:3000/pair", "http://192.168.1.20/pair", "https://192.168.1.20/pair"), urls(" 192.168.1.20 "))
        assertEquals("http://marco.local:3000/pair", urls("marco.local").first())
        assertEquals("http://nas:3000/pair", urls("NAS").first())
        assertEquals(listOf("http://192.168.1.20:8080/pair", "https://192.168.1.20:8080/pair"), urls("192.168.1.20:8080/"))
    }

    @Test fun `a domain tries https first, a scheme is kept`() {
        assertEquals("https://marco.example.com/pair", urls("marco.example.com").first())
        assertEquals("http://marco.example.com/pair", urls("http://marco.example.com").first())
        assertEquals(listOf("https://marco.example.com/pair"), urls("https://marco.example.com/admin/"))
        assertEquals(listOf("http://10.0.0.5/pair", "http://10.0.0.5:3000/pair"), urls("http://10.0.0.5"))
        assertEquals(listOf("http://10.0.0.5:3000/pair"), urls("http://10.0.0.5:3000/pair"))
    }

    @Test fun `an address outside the home is never tried over plain http by itself`() {
        assertEquals(listOf("https://marco.example.com/pair"), urls("marco.example.com"))
        assertEquals(listOf("https://marco.example.com:8443/pair"), urls("marco.example.com:8443"))
        assertEquals(listOf("https://marco.example.com/d/x"), urls("marco.example.com/d/x"))
        for (s in listOf("203.0.113.7", "172.32.0.1", "100.128.0.1", "[2001:db8::7]", "local.example.com", "marco.lan.example.com")) {
            assertEquals(s, listOf("https://$s/pair"), urls(s))
        }
        for (s in listOf("10.1.2.3", "172.16.0.9", "172.31.0.9", "100.64.0.1", "100.127.9.9", "192.168.0.2", "[fd00::2]", "[fe80::2]", "marco.lan", "marco.home.arpa", "nas")) {
            assertEquals(s, "http://$s:3000/pair", urls(s).first())
        }
    }

    @Test fun `a private link opens that screen`() {
        val key = "6de3cffc-a424-49d3-a44d-aa2d7678319c"
        assertEquals(listOf("https://marco.example.com/d/$key"), urls("https://marco.example.com/d/$key?lite=1"))
        assertEquals("http://192.168.1.20:3000/d/$key", urls("192.168.1.20:3000/d/$key").first())
    }

    @Test fun `what is no address gives nothing`() {
        for (s in listOf("", "   ", "my marco", "ftp://10.0.0.5", "javascript:alert(1)", "10.0.0.5:99999", "http://user:pass@10.0.0.5", "-bad-.com", "http://")) {
            assertTrue(s, Home.candidates(s).isEmpty())
        }
    }

    @Test fun `the origin leaves out default ports, and only http counts`() {
        assertEquals("http://marco.local", Home.originOf("http://MARCO.local:80/x?y#z"))
        assertEquals("https://a.example:8443", Home.originOf("https://a.example:8443/"))
        for (u in listOf("intent://x", "file:///etc/hosts", "about:blank", "not a url", null)) assertNull(Home.originOf(u))
        // a look-alike address is another origin
        assertEquals("http://evil.example", Home.originOf("http://192.168.1.20:3000@evil.example/"))
    }

    @Test fun `only the display's pages open`() {
        for (p in listOf("", "/", "/pair", "/index.html", "/d/6de3cffc-a424-49d3-a44d-aa2d7678319c")) assertTrue(p, Home.isDisplay(p))
        for (p in listOf("/admin/", "/pair/x", "/f/abc", "/my/abc", "/d/", "/d/a/b", "/api/health")) assertFalse(p, Home.isDisplay(p))
    }
}
