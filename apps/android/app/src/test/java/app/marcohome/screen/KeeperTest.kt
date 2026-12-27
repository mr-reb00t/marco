package app.marcohome.screen

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class KeeperTest {
    @Test fun `a photo is kept under its address without the key`() {
        val k = "k=md_0123456789"
        assertEquals("/media/photos/a.jpg?v=1", Keeper.photoKey("/media/photos/a.jpg", "v=1&$k"))
        assertEquals("/media/photos/a.jpg?v=1", Keeper.photoKey("/media/photos/a.jpg", "$k&v=1"))
        assertEquals("/media/avatars/m1", Keeper.photoKey("/media/avatars/m1", k))
        assertEquals("/media/avatars/m1", Keeper.photoKey("/media/avatars/m1", null))
    }

    @Test fun `the server's list can only name plain files of assets`() {
        assertEquals("display-BBkoJzj_.js", Shell.nameOf("/assets/display-BBkoJzj_.js"))
        for (p in listOf("/assets/../../prefs.xml", "/assets/a/b.js", "/assets/.hidden", "/admin/index.html", "assets/a.js", "/assets/", "/assets/a.js.part", "/assets/%2e%2e")) {
            assertNull(p, Shell.nameOf(p))
        }
    }
}
