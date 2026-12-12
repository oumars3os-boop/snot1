package com.snotv.nativeapp

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.RequestBody
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path
import retrofit2.http.Query

data class ChannelDto(
    val id: String,
    val name: String,
    val logo: String?,
    val group: String?,
    val url: String? = null,
    val allowed: Boolean? = null
)

data class ChannelsResponse(
    val channels: List<ChannelDto>,
    val total: Int = 0
)

data class StreamTicketResponse(
    val id: String,
    val title: String,
    val playbackUrl: String
)

data class LoginRequest(
    val phone: String,
    val password: String,
    val deviceId: String = "snot-android-tv",
    val deviceName: String = "SNOT Android TV"
)

data class LoginResponse(
    val ok: Boolean = false,
    val role: String = "",
    val token: String? = null,
    val error: String? = null
)

data class CatalogItemDto(
    val id: String,
    val title: String,
    val logo: String? = null,
    val group: String? = null,
    val year: String? = null
)

data class MoviesResponse(val movies: List<CatalogItemDto> = emptyList(), val total: Int = 0)
data class SeriesResponse(val series: List<CatalogItemDto> = emptyList(), val total: Int = 0)
data class EpisodeDto(val id: String, val title: String, val num: Int)
data class SeasonDto(val season: Int, val episodes: List<EpisodeDto> = emptyList())
data class SeriesDetailResponse(
    val title: String,
    val logo: String? = null,
    val plot: String? = null,
    val error: String? = null,
    val seasons: List<SeasonDto> = emptyList()
)

data class FavoriteResponse(
    val ids: List<String> = emptyList(),
    val isFav: Boolean = false
)

data class PlaylistDto(
    val id: Int,
    val name: String,
    val type: String,
    val channelCount: Int = 0,
    val movieCount: Int = 0,
    val seriesCount: Int = 0
)

data class PlaylistsResponse(val playlists: List<PlaylistDto> = emptyList())

data class ClientDto(
    val id: Int,
    val phone: String,
    val name: String? = null,
    val email: String? = null,
    val expiresAt: String? = null,
    val vodEnabled: Boolean = true,
    val channelCount: Int = 0
)

data class ClientsResponse(val clients: List<ClientDto> = emptyList())
data class ClientChannelsResponse(val channels: List<ChannelDto> = emptyList())
data class ProgramDto(
    val id: Int,
    val name: String,
    val channels: List<String> = emptyList()
)
data class ProgramsResponse(val groups: List<ProgramDto> = emptyList())
data class SessionsResponse(val sessions: List<SessionDto> = emptyList())
data class SessionDto(
    val jti: String,
    val device: String? = null,
    val ip: String? = null,
    val createdAt: String? = null,
    val current: Boolean = false
)
data class ApiMessage(val error: String? = null, val title: String? = null, val playbackUrl: String? = null)

interface VpsApiService {

    @POST("api/auth/login")
    suspend fun loginSession(@Body body: RequestBody): Response<LoginResponse>

    @POST("api/v1/auth/login")
    suspend fun loginApp(@Body body: LoginRequest): Response<LoginResponse>

    @POST("api/auth/logout")
    suspend fun logout(): Response<ApiMessage>

    @POST("api/v1/auth/logout")
    suspend fun logoutApp(): Response<ApiMessage>

    @GET("api/auth/me")
    suspend fun me(): Response<LoginResponse>

    @GET("api/v1/channels")
    suspend fun getChannels(@Query("limit") limit: Int = 20000): Response<ChannelsResponse>

    @GET("api/v1/vod")
    suspend fun getMovies(@Query("limit") limit: Int = 500): Response<MoviesResponse>

    @GET("api/v1/series")
    suspend fun getSeries(@Query("limit") limit: Int = 500): Response<SeriesResponse>

    @GET("api/v1/series/{id}")
    suspend fun getSeriesDetail(@Path("id", encoded = true) id: String): Response<SeriesDetailResponse>

    @GET("api/v1/favorites")
    suspend fun getFavorites(): Response<FavoriteResponse>

    @PUT("api/v1/favorites")
    suspend fun toggleFavorite(@Body body: RequestBody): Response<FavoriteResponse>

    @GET("api/v1/stream/ticket")
    suspend fun getStreamTicket(@Query("id") id: String): Response<StreamTicketResponse>

    @GET("api/playlists")
    suspend fun getPlaylists(): Response<PlaylistsResponse>

    @POST("api/playlists")
    suspend fun createPlaylist(@Body body: RequestBody): Response<ApiMessage>

    @POST("api/playlists/{id}/refresh")
    suspend fun refreshPlaylist(@Path("id") id: Int): Response<ApiMessage>

    @DELETE("api/playlists/{id}")
    suspend fun deletePlaylist(@Path("id") id: Int): Response<ApiMessage>

    @GET("api/clients")
    suspend fun getClients(): Response<ClientsResponse>

    @POST("api/clients")
    suspend fun createClient(@Body body: RequestBody): Response<ApiMessage>

    @PATCH("api/clients/{id}")
    suspend fun updateClient(@Path("id") id: Int, @Body body: RequestBody): Response<ApiMessage>

    @DELETE("api/clients/{id}")
    suspend fun deleteClient(@Path("id") id: Int): Response<ApiMessage>

    @GET("api/groups")
    suspend fun getPrograms(): Response<ProgramsResponse>

    @POST("api/groups")
    suspend fun createProgram(@Body body: RequestBody): Response<ApiMessage>

    @PUT("api/groups/{id}")
    suspend fun updateProgram(@Path("id") id: Int, @Body body: RequestBody): Response<ApiMessage>

    @DELETE("api/groups/{id}")
    suspend fun deleteProgram(@Path("id") id: Int): Response<ApiMessage>

    @GET("api/groups/channels")
    suspend fun getGroupChannels(): Response<ClientChannelsResponse>

    @GET("api/sessions")
    suspend fun getSessions(): Response<SessionsResponse>

    @DELETE("api/sessions/{id}")
    suspend fun revokeSession(@Path("id", encoded = true) id: String): Response<ApiMessage>

    @POST("api/sessions/revoke-others")
    suspend fun revokeOtherSessions(): Response<ApiMessage>

    @POST("api/clients/{id}/reset")
    suspend fun resetClientPassword(@Path("id") id: Int, @Body body: RequestBody): Response<ApiMessage>

    @GET("api/clients/{id}/channels")
    suspend fun getClientChannels(@Path("id") id: Int): Response<ClientChannelsResponse>

    @PUT("api/admin/clients/{id}/channels")
    suspend fun setClientChannels(@Path("id") id: Int, @Body body: RequestBody): Response<ApiMessage>
}

object VpsApiClient {
    const val BASE_URL = Config.DEFAULT_SITE_URL

    private const val PREFS = "snot_secure_auth"
    private const val SESSION_COOKIE = "snot_token"
    private const val APP_TOKEN = "app_token"
    private lateinit var preferences: android.content.SharedPreferences

    fun initialize(context: Context) {
        val masterKey = MasterKey.Builder(context.applicationContext)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        preferences = EncryptedSharedPreferences.create(
            context.applicationContext,
            PREFS,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    fun savedRole(): String? = preferences.getString("role", null)
    fun saveRole(role: String) = preferences.edit().putString("role", role).apply()
    fun savedAppToken(): String? = preferences.getString(APP_TOKEN, null)
    fun saveAppToken(token: String) = preferences.edit().putString(APP_TOKEN, token).apply()
    fun clearAuth() = preferences.edit().clear().apply()

    fun jsonBody(json: JSONObject): RequestBody =
        json.toString().toRequestBody("application/json; charset=utf-8".toMediaType())

    private val httpClient: OkHttpClient by lazy {
        ProxyManager.buildOkHttpClient().newBuilder()
            .readTimeout(300, TimeUnit.SECONDS)
            .addInterceptor(Interceptor { chain ->
                val requestBuilder = chain.request().newBuilder()
                preferences.getString(SESSION_COOKIE, null)?.let {
                    requestBuilder.header("Cookie", "$SESSION_COOKIE=$it")
                }
                preferences.getString(APP_TOKEN, null)?.let {
                    requestBuilder.header("Authorization", "Bearer $it")
                }
                val response = chain.proceed(requestBuilder.build())
                response.headers("Set-Cookie").forEach { value ->
                    val cookie = value.substringBefore(";")
                    if (cookie.startsWith("$SESSION_COOKIE=")) {
                        preferences.edit().putString(SESSION_COOKIE, cookie.substringAfter("=")).apply()
                    }
                }
                response
            })
            .build()
    }

    val service: VpsApiService by lazy {
        Retrofit.Builder()
            .baseUrl(BASE_URL)
            .client(httpClient)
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
