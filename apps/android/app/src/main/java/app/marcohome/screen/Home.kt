package app.marcohome.screen

import java.net.URI
import java.net.URISyntaxException

/**
 * A server ("http://192.168.1.20:3000") and the page of it this device opens: [PAIR], where the page itself pairs the
 * device with a code and shows its screen from then on, or a screen's private link ("/d/<key>") that was typed in.
 */
data class Home(val origin: String, val path: String = PAIR) {
    val url: String get() = origin + path

    companion object {
        const val PAIR = "/pair"
        const val PORT = 3000
        const val CLOUD = "https://app.marcohome.app"

        private val LINK = Regex("^/d/[A-Za-z0-9-]{1,64}/?$")
        private val HOST = Regex("^(?:[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?)(?:\\.[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?)*\\.?$")
        private val IPV4 = Regex("^\\d{1,3}(?:\\.\\d{1,3}){3}$")
        private val LOCAL = Regex("(?:^[^.]+|\\.(?:local|lan|home|internal|home\\.arpa))$", RegexOption.IGNORE_CASE)

        /** Scheme, host and port of an address ("https://marco.example.com", default ports left out), or null. */
        fun originOf(url: String?): String? {
            val u = try {
                URI(url ?: return null)
            } catch (_: URISyntaxException) {
                return null
            }
            val scheme = u.scheme?.lowercase() ?: return null
            val host = u.host?.lowercase() ?: return null
            if (scheme != "http" && scheme != "https") return null
            val port = if (u.port == -1 || u.port == (if (scheme == "http") 80 else 443)) "" else ":${u.port}"
            return "$scheme://$host$port"
        }

        /** The pages this app shows: never the admin or anything else of the server. */
        fun isDisplay(path: String?): Boolean =
            path.isNullOrEmpty() || path == "/" || path == PAIR || path == "/index.html" || LINK.matches(path)

        /**
         * What an address typed by a person may mean, most likely first: "192.168.1.20", "marco.local:3100",
         * "marco.example.com", or a whole link copied from the admin. Empty when it is no address.
         */
        fun candidates(typed: String): List<Home> {
            val s = typed.trim().trimEnd('/')
            if (s.isEmpty() || s.any { it.isWhitespace() }) return emptyList()
            val scheme = Regex("^(https?)://", RegexOption.IGNORE_CASE).find(s)?.groupValues?.get(1)?.lowercase()
            if (scheme == null && "://" in s) return emptyList()
            val rest = if (scheme == null) s else s.substringAfter("://")
            val authority = rest.substringBefore('/').substringBefore('?').substringBefore('#')
            val path = rest.removePrefix(authority).substringBefore('?').substringBefore('#')
            if ('@' in authority || authority.endsWith(':')) return emptyList()
            val v6 = authority.startsWith("[")
            val host = if (v6) authority.substringBefore(']') + "]" else authority.substringBefore(':')
            val port = authority.removePrefix(host).removePrefix(":")
            if (!v6 && !HOST.matches(host)) return emptyList()
            if (port.isNotEmpty() && port.toIntOrNull()?.let { it in 1..65535 } != true) return emptyList()
            val page = if (LINK.matches(path)) path.trimEnd('/') else PAIR

            val bases = when {
                scheme != null && port.isNotEmpty() -> listOf("$scheme://$host:$port")
                // the port left out of a home address is more often forgotten than 80
                scheme != null -> listOf("$scheme://$host") + (if (scheme == "http") listOf("http://$host:$PORT") else emptyList())
                port.isNotEmpty() -> listOf("http://$host:$port", "https://$host:$port")
                v6 || IPV4.matches(host) || LOCAL.containsMatchIn(host) -> listOf("http://$host:$PORT", "http://$host", "https://$host")
                else -> listOf("https://$host", "http://$host:$PORT", "http://$host")
            }
            return bases.mapNotNull { originOf(it) }.distinct().map { Home(it, page) }
        }
    }
}
