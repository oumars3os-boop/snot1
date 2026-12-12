package com.snotv.nativeapp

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

    fun buildProxy(): Proxy? {
        if (!Config.PROXY_ENABLED) return null
        val type = if (Config.PROXY_TYPE.equals("SOCKS", ignoreCase = true)) {
            Proxy.Type.SOCKS
        } else {
            Proxy.Type.HTTP
        }
        return Proxy(type, InetSocketAddress(Config.PROXY_HOST, Config.PROXY_PORT))
    }

    fun buildOkHttpClient(): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .connectTimeout(Config.CONNECT_TIMEOUT_S, TimeUnit.SECONDS)
            .readTimeout(Config.READ_TIMEOUT_S, TimeUnit.SECONDS)
            .addInterceptor { chain ->
                chain.proceed(
                    chain.request().newBuilder()
                        .header("User-Agent", Config.DESKTOP_UA)
                        .build()
                )
            }

        buildProxy()?.let(builder::proxy)

        if (Config.PROXY_USER.isNotEmpty()) {
            builder.proxyAuthenticator(object : Authenticator {
                override fun authenticate(route: Route?, response: Response): Request? {
                    if (response.request.header("Proxy-Authorization") != null) return null
                    val credential = Credentials.basic(Config.PROXY_USER, Config.PROXY_PASS)
                    return response.request.newBuilder()
                        .header("Proxy-Authorization", credential)
                        .build()
                }
            })
        }
        return builder.build()
    }

    fun testProxy(): String {
        if (!Config.PROXY_ENABLED) return "ERREUR: proxy désactivé"
        return try {
            buildOkHttpClient().newCall(
                Request.Builder().url("https://api.ipify.org").build()
            ).execute().use { response ->
                if (!response.isSuccessful) {
                    "ERREUR: le serveur a répondu HTTP ${response.code}"
                } else {
                    response.body?.string()?.trim() ?: "ERREUR: réponse vide"
                }
            }
        } catch (e: Exception) {
            "ERREUR: ${e.message ?: "échec de connexion"}"
        }
    }
}
