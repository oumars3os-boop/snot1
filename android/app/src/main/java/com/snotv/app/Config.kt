package com.snotv.app

object Config {
    // URL du site à charger (VPS direct)
    const val DEFAULT_SITE_URL = "https://snot1-production.up.railway.app/" // adresse 2 fermée : http://135.126.194.109:3000/

    // ====== PROXY VPS ======
    const val PROXY_ENABLED = false
    const val PROXY_HOST = "135.126.194.109"
    const val PROXY_PORT = 3128
    const val PROXY_TYPE = "HTTP"
    const val PROXY_USER = ""
    const val PROXY_PASS = ""

    // Timeouts réseau
    const val CONNECT_TIMEOUT_S = 15L
    const val READ_TIMEOUT_S = 30L

    // User-Agent desktop (contourne les blocages Android/TV)
    const val DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
}
