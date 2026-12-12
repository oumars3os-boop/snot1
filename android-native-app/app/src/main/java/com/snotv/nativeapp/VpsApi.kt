package com.snotv.nativeapp

import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.GET
import retrofit2.http.Query

// Modèle de données de la chaîne (sans aucune URL brute de fournisseur)
data class ChannelDto(
    val id: String,
    val name: String,
    val logo: String?,
    val group: String?
)

data class ChannelsResponse(
    val channels: List<ChannelDto>,
    val total: Int
)

data class StreamTicketResponse(
    val id: String,
    val title: String,
    val playbackUrl: String
)

interface VpsApiService {

    // Récupération de la liste des chaînes depuis le VPS
    @GET("api/channels")
    suspend fun getChannels(@Query("limit") limit: Int = 5000): Response<ChannelsResponse>

    // Obtention du ticket de lecture vidéo sécurisé auprès du VPS
    @GET("api/stream/ticket")
    suspend fun getStreamTicket(@Query("id") id: String): Response<StreamTicketResponse>
}

object VpsApiClient {
    // 🌐 ADRESSE UNIQUE ET CONFIGURABLE DU VPS (Changer ici pour faire évoluer le domaine)
    const val BASE_URL = Config.DEFAULT_SITE_URL

    val service: VpsApiService by lazy {
        Retrofit.Builder()
            .baseUrl(BASE_URL)
            .client(ProxyManager.buildOkHttpClient())
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(VpsApiService::class.java)
    }

    fun getFullStreamUrl(relativeOrAbsolute: String): String {
        return if (relativeOrAbsolute.startsWith("http")) {
            relativeOrAbsolute
        } else {
            BASE_URL.removeSuffix("/") + relativeOrAbsolute
        }
    }
}
