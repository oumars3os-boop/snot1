package com.snotv.app

object Config {
    // URL du site à charger
    const val DEFAULT_SITE_URL = "https://snot1-production.up.railway.app"

    // ====== PROXY VPS ======
    // Passe à true UNIQUEMENT après avoir testé avec :
    // curl -x http://135.126.194.109:3128 -U user:pass https://api.ipify.org
    // La réponse doit être : 135.126.194.109
    const val PROXY_ENABLED = false
    const val PROXY_HOST = "135.126.194.109"
    const val PROXY_PORT = 3128                // 3128 = Squid HTTP, 1080 = SOCKS5
    const val PROXY_TYPE = "HTTP"              // "HTTP" ou "SOCKS"
    const val PROXY_USER = "monuser"           // vide si pas d'auth
    const val PROXY_PASS = "monmotdepasse"     // vide si pas d'auth

    // Timeouts réseau
    const val CONNECT_TIMEOUT_S = 15L
    const val READ_TIMEOUT_S = 30L

    // User-Agent desktop (contourne les blocages Android/TV)
    const val DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
}
