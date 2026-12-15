package com.snotv.app

import java.net.InetSocketAddress
import java.net.Proxy
import java.util.concurrent.TimeUnit
import okhttp3.Authenticator
import okhttp3.Credentials
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.Route

object ProxyManager {

    /** Construit l'objet Proxy à partir de Config. Retourne null si désactivé. */
    fun buildProxy(): Proxy? {
        if (!Config.PROXY_ENABLED) return null
        val type = if (Config.PROXY_TYPE.equals("SOCKS", true)) Proxy.Type.SOCKS else Proxy.Type.HTTP
        return Proxy(type, InetSocketAddress(Config.PROXY_HOST, Config.PROXY_PORT))
    }

    /** Construit un OkHttpClient configuré avec le proxy + auth + timeouts. */
    fun buildOkHttpClient(): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .connectTimeout(Config.CONNECT_TIMEOUT_S, TimeUnit.SECONDS)
            .readTimeout(Config.READ_TIMEOUT_S, TimeUnit.SECONDS)

        buildProxy()?.let { builder.proxy(it) }

        if (Config.PROXY_USER.isNotEmpty()) {
            builder.proxyAuthenticator(object : Authenticator {
                override fun authenticate(route: Route?, response: Response): Request? {
                    val credential = Credentials.basic(Config.PROXY_USER, Config.PROXY_PASS)
                    return response.request.newBuilder()
                        .header("Proxy-Authorization", credential)
                        .build()
                }
            })
        }
        return builder.build()
    }

    /**
     * Teste le proxy en appelant api.ipify.org.
     * Retourne l'IP vue par le serveur, ou "ERREUR: ..." en cas de problème.
     */
    fun testProxy(): String {
        return try {
            val client = buildOkHttpClient()
            val request = Request.Builder().url("https://api.ipify.org").build()
            val response = client.newCall(request).execute()
            response.body?.string()?.trim() ?: "ERREUR: réponse vide"
        } catch (e: Exception) {
            "ERREUR: ${e.message}"
        }
    }
}
