package com.snot.admin

import android.os.Bundle
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.type
import coil.compose.AsyncImage
import com.snotv.nativeapp.ApiMessage
import com.snotv.nativeapp.ChannelDto
import com.snotv.nativeapp.ClientDto
import com.snotv.nativeapp.ClientsResponse
import com.snotv.nativeapp.Config
import com.snotv.nativeapp.ExoPlayerView
import com.snotv.nativeapp.LoginRequest
import com.snotv.nativeapp.PlaylistDto
import com.snotv.nativeapp.ProgramDto
import com.snotv.nativeapp.SeriesDetailResponse
import com.snotv.nativeapp.SessionDto
import com.snotv.nativeapp.VpsApiClient
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import retrofit2.Response

private val background = Color(0xFF090B10)
private val panel = Color(0xFF171B25)
private val accent = Color(0xFF6D5DFB)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
        VpsApiClient.initialize(applicationContext)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                background = background,
                surface = panel,
                primary = accent,
                onBackground = Color.White,
                onSurface = Color.White
            )) {
                SnotTvApp()
            }
        }
    }
}

private fun responseError(response: Response<*>): String {
    val body = response.errorBody()?.string()
    return try {
        JSONObject(body ?: "").optString("error").ifBlank { "Erreur HTTP ${response.code()}" }
    } catch (_: Exception) {
        "Erreur HTTP ${response.code()}"
    }
}

@Composable
private fun SnotTvApp() {
    val scope = rememberCoroutineScope()
    var role by remember { mutableStateOf(VpsApiClient.savedRole()) }
    var identifier by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var tab by remember { mutableStateOf("Direct") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var search by remember { mutableStateOf("") }
    var refresh by remember { mutableStateOf(0) }
    var channels by remember { mutableStateOf<List<ChannelDto>>(emptyList()) }
    var favorites by remember { mutableStateOf<Set<String>>(emptySet()) }
    var movies by remember { mutableStateOf(emptyList<com.snotv.nativeapp.CatalogItemDto>()) }
    var series by remember { mutableStateOf(emptyList<com.snotv.nativeapp.CatalogItemDto>()) }
    var seriesDetail by remember { mutableStateOf<SeriesDetailResponse?>(null) }
    var playlists by remember { mutableStateOf<List<PlaylistDto>>(emptyList()) }
    var clients by remember { mutableStateOf<List<ClientDto>>(emptyList()) }
    var programs by remember { mutableStateOf<List<ProgramDto>>(emptyList()) }
    var programChannels by remember { mutableStateOf<List<ChannelDto>>(emptyList()) }
    var sessions by remember { mutableStateOf<List<SessionDto>>(emptyList()) }
    var selectedClient by remember { mutableStateOf<ClientDto?>(null) }
    var clientChannels by remember { mutableStateOf<List<ChannelDto>>(emptyList()) }
    var assignedUrls by remember { mutableStateOf<Set<String>>(emptySet()) }
    var selectedStream by remember { mutableStateOf<Pair<String, String>?>(null) }
    var autoStartedLive by remember { mutableStateOf(false) }
    var liveChannelId by remember { mutableStateOf<String?>(null) }
    var showAddPlaylist by remember { mutableStateOf(false) }
    var showAddClient by remember { mutableStateOf(false) }
    var showProgramDialog by remember { mutableStateOf(false) }
    var editedProgram by remember { mutableStateOf<ProgramDto?>(null) }
    var programName by remember { mutableStateOf("") }
    var selectedProgramChannels by remember { mutableStateOf<Set<String>>(emptySet()) }
    var playlistType by remember { mutableStateOf("api") }
    var playlistName by remember { mutableStateOf("") }
    var playlistServer by remember { mutableStateOf("") }
    var playlistUsername by remember { mutableStateOf("") }
    var playlistPassword by remember { mutableStateOf("") }
    var playlistUrl by remember { mutableStateOf("") }
    var playlistText by remember { mutableStateOf("") }
    var clientName by remember { mutableStateOf("") }
    var clientEmail by remember { mutableStateOf("") }
    var clientPhone by remember { mutableStateOf("") }
    var clientPassword by remember { mutableStateOf("") }
    var clientMonths by remember { mutableStateOf("1") }
    var resetClient by remember { mutableStateOf<ClientDto?>(null) }
    var resetPassword by remember { mutableStateOf("") }

    val service = VpsApiClient.service
    val isAdmin = role == "admin"
    val tabs = if (isAdmin) listOf("Direct", "Films", "Séries", "Playlists", "Programmes", "Clients", "Sessions")
        else listOf("Direct", "Films", "Séries")

    suspend fun play(id: String, title: String, channelId: String? = null) {
        loading = true
        error = null
        try {
            val response = service.getStreamTicket(id)
            if (!response.isSuccessful) {
                error = responseError(response)
            } else {
                val ticket = response.body()
                if (ticket?.playbackUrl.isNullOrBlank()) {
                    error = "Le serveur n’a pas fourni de lien de lecture."
                } else {
                    selectedStream = VpsApiClient.getFullStreamUrl(ticket.playbackUrl!!) to
                        (ticket.title.ifBlank { title })
                    liveChannelId = channelId
                }
            }
        } catch (cause: Exception) {
            error = cause.message ?: "Lecture impossible"
        } finally {
            loading = false
        }
    }

    LaunchedEffect(Unit) {
        if (role != null) {
            try {
                val check: Response<*> = if (role == "admin") service.me() else service.getChannels()
                // Seule une réponse 401/403 prouve que la session est invalide. Un réseau lent,
                // un serveur qui démarre (5xx) ou un délai dépassé ne doivent jamais déconnecter.
                if (check.code() == 401 || check.code() == 403) {
                    VpsApiClient.clearAuth()
                    role = null
                }
            } catch (_: Exception) {
                // Erreur réseau : on garde la session.
            }
        }
    }

    LaunchedEffect(role, tab, refresh) {
        if (role == null || selectedStream != null) return@LaunchedEffect
        loading = true
        error = null
        seriesDetail = null
        try {
            when (tab) {
                "Direct" -> {
                    val res = service.getChannels()
                    if (!res.isSuccessful) error = responseError(res)
                    else {
                        val availableChannels = res.body()?.channels.orEmpty()
                        channels = availableChannels
                        if (role == "client" && !autoStartedLive && selectedStream == null && availableChannels.isNotEmpty()) {
                            autoStartedLive = true
                            var favoriteLoadError: String? = null
                            val favoriteIds = try {
                                val fav = service.getFavorites()
                                if (fav.isSuccessful) {
                                    fav.body()?.ids.orEmpty().toSet().also { favorites = it }
                                } else {
                                    favoriteLoadError = responseError(fav)
                                    emptySet()
                                }
                            } catch (cause: Exception) {
                                favoriteLoadError = cause.message ?: "Impossible de charger les favoris"
                                emptySet()
                            }
                            val firstChannel = availableChannels.firstOrNull { it.id in favoriteIds }
                                ?: availableChannels.first()
                            play(firstChannel.id, firstChannel.name, firstChannel.id)
                            if (selectedStream != null && favoriteLoadError != null) {
                                error = "Favoris indisponibles; lecture de la première chaîne."
                            }
                        }
                    }
                }
                "Films" -> {
                    val res = service.getMovies()
                    if (!res.isSuccessful) error = responseError(res)
                    else movies = res.body()?.movies.orEmpty()
                }
                "Séries" -> {
                    val res = service.getSeries()
                    if (!res.isSuccessful) error = responseError(res)
                    else series = res.body()?.series.orEmpty()
                }
                "Playlists" -> {
                    val res = service.getPlaylists()
                    if (!res.isSuccessful) error = responseError(res)
                    else playlists = res.body()?.playlists.orEmpty()
                }
                "Programmes" -> {
                    val groupsResponse = service.getPrograms()
                    val channelsResponse = service.getGroupChannels()
                    if (!groupsResponse.isSuccessful) error = responseError(groupsResponse)
                    else if (!channelsResponse.isSuccessful) error = responseError(channelsResponse)
                    else {
                        programs = groupsResponse.body()?.groups.orEmpty()
                        programChannels = channelsResponse.body()?.channels.orEmpty()
                    }
                }
                "Clients" -> {
                    val res = service.getClients()
                    if (!res.isSuccessful) error = responseError(res)
                    else clients = res.body()?.clients.orEmpty()
                }
                "Sessions" -> {
                    val res = service.getSessions()
                    if (!res.isSuccessful) error = responseError(res)
                    else sessions = res.body()?.sessions.orEmpty()
                }
            }
        } catch (cause: Exception) {
            error = cause.message ?: "Erreur réseau"
        } finally {
            loading = false
        }
    }

    suspend fun startLogin() {
        loading = true
        error = null
        try {
            val appLogin = service.loginApp(LoginRequest(identifier.trim(), password))
            if (!appLogin.isSuccessful) {
                error = responseError(appLogin)
                return
            }
            val auth = appLogin.body()
            if (auth?.token.isNullOrBlank() || auth.role !in listOf("admin", "client")) {
                error = "Le serveur n’a pas fourni de session valide."
                return
            }
            VpsApiClient.saveAppToken(auth.token!!)
            if (auth.role == "admin") {
                val json = JSONObject().put("phone", identifier.trim()).put("password", password)
                val session = service.loginSession(VpsApiClient.jsonBody(json))
                if (!session.isSuccessful) {
                    service.logoutApp()
                    VpsApiClient.clearAuth()
                    error = responseError(session)
                    return
                }
                // /api/auth/login remplace le jeton applicatif : il faut garder le nouveau.
                session.body()?.token?.takeIf { it.isNotBlank() }?.let { VpsApiClient.saveAppToken(it) }
            }
            role = auth.role
            VpsApiClient.saveRole(auth.role)
            identifier = ""
            password = ""
        } catch (cause: Exception) {
            error = cause.message ?: "Connexion impossible"
        } finally {
            loading = false
        }
    }

    suspend fun signOut() {
        try {
            service.logoutApp()
            if (role == "admin") service.logout()
        } catch (_: Exception) {
        }
        VpsApiClient.clearAuth()
        role = null
        selectedStream = null
        selectedClient = null
        autoStartedLive = false
    }

    if (selectedStream != null) {
        BackHandler {
            selectedStream = null
            liveChannelId = null
        }
        Surface(Modifier.fillMaxSize(), color = Color.Black) {
            if (!isAdmin && liveChannelId != null) {
                ClientDecoderScreen(
                    channels = channels,
                    favorites = favorites,
                    selectedChannelId = liveChannelId,
                    streamUrl = selectedStream!!.first,
                    title = selectedStream!!.second,
                    onChannelSelected = { channel -> scope.launch { play(channel.id, channel.name, channel.id) } },
                    onFavorite = { channel ->
                        scope.launch {
                            try {
                                val response = service.toggleFavorite(
                                    VpsApiClient.jsonBody(JSONObject().put("channelId", channel.id))
                                )
                                if (response.isSuccessful) favorites = response.body()?.ids.orEmpty().toSet()
                                else error = responseError(response)
                            } catch (cause: Exception) {
                                error = cause.message ?: "Impossible de modifier les favoris"
                            }
                        }
                    },
                    onExit = {
                        selectedStream = null
                        liveChannelId = null
                    },
                    error = error
                )
            } else {
                ExoPlayerView(
                    streamUrl = selectedStream!!.first,
                    title = selectedStream!!.second,
                    onBack = {
                        selectedStream = null
                        liveChannelId = null
                    }
                )
            }
        }
        return
    }

    if (role == null) {
        LoginScreen(
            identifier = identifier,
            onIdentifier = { identifier = it },
            password = password,
            onPassword = { password = it },
            loading = loading,
            error = error,
            onLogin = { scope.launch { startLogin() } }
        )
        return
    }

    Surface(Modifier.fillMaxSize(), color = background) {
        Column(Modifier.fillMaxSize().padding(horizontal = 28.dp, vertical = 18.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text("SNOT", fontSize = 30.sp, fontWeight = FontWeight.Bold)
                    Text(
                        if (isAdmin) "Administration · Connecté" else "Télévision · Connecté",
                        color = Color.LightGray,
                        fontSize = 14.sp
                    )
                }
                TextButton(onClick = { scope.launch { signOut() } }) {
                    Text("Déconnexion")
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                tabs.forEach { item ->
                    if (tab == item) {
                        Button(onClick = { tab = item; search = "" }, colors = ButtonDefaults.buttonColors(containerColor = accent)) {
                            Text(item)
                        }
                    } else {
                        OutlinedButton(onClick = { tab = item; search = "" }) { Text(item) }
                    }
                }
            }
            if (tab in listOf("Direct", "Films", "Séries")) {
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    label = { Text("Rechercher") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(0.65f)
                )
                Spacer(Modifier.height(8.dp))
            }
            error?.let { Text(it, color = Color(0xFFFF7777), modifier = Modifier.padding(vertical = 8.dp)) }
            if (loading) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            } else when (tab) {
                "Direct" -> ChannelGrid(
                    channels.filter { it.name.contains(search, true) || it.group.orEmpty().contains(search, true) },
                    favorites,
                    isAdmin,
                    onPlay = { channel -> scope.launch { play(channel.id, channel.name, if (isAdmin) null else channel.id) } },
                    onFavorite = { channel ->
                        scope.launch {
                            try {
                                val response = service.toggleFavorite(
                                    VpsApiClient.jsonBody(JSONObject().put("channelId", channel.id))
                                )
                                if (response.isSuccessful) favorites = response.body()?.ids.orEmpty().toSet()
                                else error = responseError(response)
                            } catch (cause: Exception) {
                                error = cause.message ?: "Impossible de modifier les favoris"
                            }
                        }
                    }
                )
                "Films" -> CatalogGrid(
                    movies.filter { it.title.contains(search, true) || it.group.orEmpty().contains(search, true) },
                    onSelect = { item -> scope.launch { play(item.id, item.title) } }
                )
                "Séries" -> {
                    if (seriesDetail == null) {
                        CatalogGrid(
                            series.filter { it.title.contains(search, true) || it.group.orEmpty().contains(search, true) },
                            onSelect = { item ->
                                scope.launch {
                                    loading = true
                                    try {
                                        val result = service.getSeriesDetail(item.id)
                                        if (result.isSuccessful) seriesDetail = result.body()
                                        else error = responseError(result)
                                    } catch (cause: Exception) {
                                        error = cause.message ?: "Impossible de charger la série"
                                    } finally {
                                        loading = false
                                    }
                                }
                            }
                        )
                    } else {
                        SeriesEpisodes(
                            detail = seriesDetail!!,
                            onBack = { seriesDetail = null },
                            onPlay = { episode -> scope.launch { play(episode.id, episode.title) } }
                        )
                    }
                }
                "Playlists" -> AdminPlaylists(
                    playlists = playlists,
                    onAdd = { showAddPlaylist = true },
                    onRefresh = { playlist ->
                        scope.launch {
                            loading = true
                            try {
                                val res = service.refreshPlaylist(playlist.id)
                                if (!res.isSuccessful) error = responseError(res)
                                refresh++
                            } catch (cause: Exception) {
                                error = cause.message ?: "Rafraîchissement impossible"
                            } finally {
                                loading = false
                            }
                        }
                    },
                    onDelete = { playlist ->
                        scope.launch {
                            try {
                                val res = service.deletePlaylist(playlist.id)
                                if (!res.isSuccessful) error = responseError(res) else refresh++
                            } catch (cause: Exception) {
                                error = cause.message ?: "Suppression impossible"
                            }
                        }
                    }
                )
                "Programmes" -> AdminPrograms(
                    programs = programs,
                    onAdd = {
                        editedProgram = null
                        programName = ""
                        selectedProgramChannels = emptySet()
                        showProgramDialog = true
                    },
                    onEdit = { program ->
                        editedProgram = program
                        programName = program.name
                        selectedProgramChannels = program.channels.toSet()
                        showProgramDialog = true
                    },
                    onDelete = { program ->
                        scope.launch {
                            try {
                                val res = service.deleteProgram(program.id)
                                if (!res.isSuccessful) error = responseError(res) else refresh++
                            } catch (cause: Exception) {
                                error = cause.message ?: "Suppression impossible"
                            }
                        }
                    }
                )
                "Clients" -> if (selectedClient == null) {
                    AdminClients(
                        clients = clients,
                        onAdd = { showAddClient = true },
                        onAction = { client, action ->
                            scope.launch {
                                try {
                                    val res = when (action) {
                                        "delete" -> service.deleteClient(client.id)
                                        "test24h" -> service.updateClient(client.id, VpsApiClient.jsonBody(JSONObject().put("action", "test24h")))
                                        "months" -> service.updateClient(client.id, VpsApiClient.jsonBody(JSONObject().put("months", 1)))
                                        "vod" -> service.updateClient(client.id, VpsApiClient.jsonBody(JSONObject().put("vodEnabled", !client.vodEnabled)))
                                        else -> return@launch
                                    }
                                    if (!res.isSuccessful) error = responseError(res) else refresh++
                                } catch (cause: Exception) {
                                    error = cause.message ?: "Action impossible"
                                }
                            }
                        },
                        onResetPassword = { resetClient = it },
                        onChannels = { client ->
                            scope.launch {
                                loading = true
                                error = null
                                try {
                                    val res = service.getClientChannels(client.id)
                                    if (!res.isSuccessful) error = responseError(res) else {
                                        selectedClient = client
                                        clientChannels = res.body()?.channels.orEmpty()
                                        assignedUrls = clientChannels.filter { it.url != null && it.allowed == true }
                                            .mapNotNull { it.url }.toSet()
                                    }
                                } catch (cause: Exception) {
                                    error = cause.message ?: "Impossible de charger les chaînes"
                                } finally {
                                    loading = false
                                }
                            }
                        }
                    )
                } else {
                    ChannelAssignments(
                        client = selectedClient!!,
                        channels = clientChannels,
                        assigned = assignedUrls,
                        onToggle = { url -> assignedUrls = if (url in assignedUrls) assignedUrls - url else assignedUrls + url },
                        onBack = { selectedClient = null },
                        onSave = {
                            scope.launch {
                                loading = true
                                try {
                                    val json = JSONObject().put("urls", JSONArray(assignedUrls.toList()))
                                    val res = service.setClientChannels(selectedClient!!.id, VpsApiClient.jsonBody(json))
                                    if (!res.isSuccessful) error = responseError(res)
                                    else {
                                        selectedClient = null
                                        refresh++
                                    }
                                } catch (cause: Exception) {
                                    error = cause.message ?: "Impossible d’enregistrer les chaînes"
                                } finally {
                                    loading = false
                                }
                            }
                        }
                    )
                }
                "Sessions" -> AdminSessions(
                    sessions = sessions,
                    onRevoke = { session ->
                        scope.launch {
                            try {
                                val res = service.revokeSession(session.jti)
                                if (!res.isSuccessful) error = responseError(res) else refresh++
                            } catch (cause: Exception) {
                                error = cause.message ?: "Révocation impossible"
                            }
                        }
                    },
                    onRevokeOthers = {
                        scope.launch {
                            try {
                                val res = service.revokeOtherSessions()
                                if (!res.isSuccessful) error = responseError(res) else refresh++
                            } catch (cause: Exception) {
                                error = cause.message ?: "Révocation impossible"
                            }
                        }
                    }
                )
                else -> Unit
            }
        }
    }

    if (showAddPlaylist) {
        PlaylistDialog(
            type = playlistType,
            onType = { playlistType = it },
            name = playlistName,
            onName = { playlistName = it },
            server = playlistServer,
            onServer = { playlistServer = it },
            username = playlistUsername,
            onUsername = { playlistUsername = it },
            password = playlistPassword,
            onPassword = { playlistPassword = it },
            url = playlistUrl,
            onUrl = { playlistUrl = it },
            text = playlistText,
            onText = { playlistText = it },
            busy = loading,
            onDismiss = { showAddPlaylist = false },
            onSave = {
                scope.launch {
                    loading = true
                    error = null
                    try {
                        val body = JSONObject().put("type", playlistType).put("name", playlistName)
                        when (playlistType) {
                            "api" -> body.put("server", playlistServer).put("username", playlistUsername).put("password", playlistPassword)
                            "url" -> body.put("url", playlistUrl)
                            "text" -> body.put("text", playlistText)
                        }
                        val res = service.createPlaylist(VpsApiClient.jsonBody(body))
                        if (!res.isSuccessful) error = responseError(res) else {
                            showAddPlaylist = false
                            playlistName = ""; playlistServer = ""; playlistUsername = ""
                            playlistPassword = ""; playlistUrl = ""; playlistText = ""
                            refresh++
                        }
                    } catch (cause: Exception) {
                        error = cause.message ?: "Création impossible"
                    } finally {
                        loading = false
                    }
                }
            }
        )
    }

    if (showAddClient) {
        ClientDialog(
            name = clientName,
            onName = { clientName = it },
            email = clientEmail,
            onEmail = { clientEmail = it },
            phone = clientPhone,
            onPhone = { clientPhone = it },
            password = clientPassword,
            onPassword = { clientPassword = it },
            months = clientMonths,
            onMonths = { clientMonths = it },
            busy = loading,
            onDismiss = { showAddClient = false },
            onSave = {
                scope.launch {
                    loading = true
                    error = null
                    try {
                        val body = JSONObject()
                            .put("name", clientName)
                            .put("email", clientEmail)
                            .put("phone", clientPhone)
                            .put("password", clientPassword)
                            .put("months", clientMonths.toIntOrNull() ?: 1)
                        val res = service.createClient(VpsApiClient.jsonBody(body))
                        if (!res.isSuccessful) error = responseError(res) else {
                            showAddClient = false
                            clientName = ""; clientEmail = ""; clientPhone = ""; clientPassword = ""
                            refresh++
                        }
                    } catch (cause: Exception) {
                        error = cause.message ?: "Création impossible"
                    } finally {
                        loading = false
                    }
                }
            }
        )
    }

    if (showProgramDialog) {
        ProgramDialog(
            name = programName,
            onName = { programName = it },
            channels = programChannels,
            selected = selectedProgramChannels,
            onToggle = { url ->
                selectedProgramChannels = if (url in selectedProgramChannels) {
                    selectedProgramChannels - url
                } else {
                    selectedProgramChannels + url
                }
            },
            busy = loading,
            onDismiss = { showProgramDialog = false },
            onSave = {
                scope.launch {
                    loading = true
                    error = null
                    try {
                        val payload = JSONObject()
                            .put("name", programName.trim())
                            .put("channels", JSONArray(selectedProgramChannels.toList()))
                        val response = editedProgram?.let {
                            service.updateProgram(it.id, VpsApiClient.jsonBody(payload))
                        } ?: service.createProgram(VpsApiClient.jsonBody(payload))
                        if (!response.isSuccessful) error = responseError(response) else {
                            showProgramDialog = false
                            refresh++
                        }
                    } catch (cause: Exception) {
                        error = cause.message ?: "Enregistrement impossible"
                    } finally {
                        loading = false
                    }
                }
            }
        )
    }

    resetClient?.let { client ->
        AlertDialog(
            onDismissRequest = { resetClient = null; resetPassword = "" },
            title = { Text("Réinitialiser le mot de passe") },
            text = {
                Field("Nouveau mot de passe (6 caractères min.)", resetPassword, { resetPassword = it }, secret = true)
            },
            confirmButton = {
                Button(
                    onClick = {
                        scope.launch {
                            loading = true
                            try {
                                val body = JSONObject().put("password", resetPassword)
                                val response = service.resetClientPassword(client.id, VpsApiClient.jsonBody(body))
                                if (!response.isSuccessful) error = responseError(response)
                                else {
                                    resetClient = null
                                    resetPassword = ""
                                }
                            } catch (cause: Exception) {
                                error = cause.message ?: "Réinitialisation impossible"
                            } finally {
                                loading = false
                            }
                        }
                    },
                    enabled = !loading && resetPassword.length >= 6
                ) { Text("Enregistrer") }
            },
            dismissButton = {
                TextButton(onClick = { resetClient = null; resetPassword = "" }) { Text("Annuler") }
            }
        )
    }
}

@Composable
private fun ClientDecoderScreen(
    channels: List<ChannelDto>,
    favorites: Set<String>,
    selectedChannelId: String?,
    streamUrl: String,
    title: String,
    onChannelSelected: (ChannelDto) -> Unit,
    onFavorite: (ChannelDto) -> Unit,
    onExit: () -> Unit,
    error: String?
) {
    var showFavoritesOnly by remember { mutableStateOf(false) }
    var showChannelPanel by remember { mutableStateOf(true) }
    var selectedRow by remember(selectedChannelId) {
        mutableStateOf(channels.indexOfFirst { it.id == selectedChannelId }.coerceAtLeast(0))
    }
    val listState = rememberLazyListState()
    val panelScope = rememberCoroutineScope()
    val visibleChannels = if (showFavoritesOnly) {
        channels.filter { it.id in favorites }
    } else {
        channels
    }

    Box(
        Modifier.fillMaxSize().background(Color.Black)
            .onPreviewKeyEvent { event ->
                if (event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                when (event.nativeKeyEvent.keyCode) {
                    android.view.KeyEvent.KEYCODE_CHANNEL_UP, android.view.KeyEvent.KEYCODE_DPAD_RIGHT -> {
                        if (channels.isNotEmpty()) onChannelSelected(channels[(channels.indexOfFirst { it.id == selectedChannelId }.coerceAtLeast(0) + 1) % channels.size])
                        true
                    }
                    android.view.KeyEvent.KEYCODE_CHANNEL_DOWN, android.view.KeyEvent.KEYCODE_DPAD_LEFT -> {
                        if (channels.isNotEmpty()) onChannelSelected(channels[(channels.indexOfFirst { it.id == selectedChannelId }.let { if (it < 0) 0 else it - 1 } + channels.size) % channels.size])
                        true
                    }
                    android.view.KeyEvent.KEYCODE_BACK -> { onExit(); true }
                    android.view.KeyEvent.KEYCODE_DPAD_UP -> {
                        showChannelPanel = true
                        if (visibleChannels.isNotEmpty()) {
                            selectedRow = (selectedRow - 1).coerceAtLeast(0)
                            panelScope.launch { listState.animateScrollToItem(selectedRow) }
                        }
                        true
                    }
                    android.view.KeyEvent.KEYCODE_DPAD_DOWN -> {
                        showChannelPanel = true
                        if (visibleChannels.isNotEmpty()) {
                            selectedRow = (selectedRow + 1).coerceAtMost(visibleChannels.lastIndex)
                            panelScope.launch { listState.animateScrollToItem(selectedRow) }
                        }
                        true
                    }
                    android.view.KeyEvent.KEYCODE_DPAD_CENTER, android.view.KeyEvent.KEYCODE_ENTER -> {
                        visibleChannels.getOrNull(selectedRow)?.let(onChannelSelected)
                        true
                    }
                    else -> false
                }
            }
    ) {
        ExoPlayerView(streamUrl = streamUrl, title = title, onBack = onExit)
        if (showChannelPanel) {
            Column(
                Modifier
                    .align(Alignment.CenterStart)
                    .width(340.dp)
                    .fillMaxHeight()
                    .background(background.copy(alpha = 0.96f))
                    .padding(horizontal = 16.dp, vertical = 12.dp)
            ) {
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column {
                    Text("SNOT TV", fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    Text("Télévision en direct", color = Color.LightGray, fontSize = 12.sp)
                }
                TextButton(onClick = { showChannelPanel = false }) { Text("Plein écran") }
                TextButton(onClick = onExit) { Text("Retour") }
            }
            Row(
                Modifier.fillMaxWidth().padding(vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (showFavoritesOnly) {
                    OutlinedButton(onClick = { showFavoritesOnly = false }) { Text("Toutes") }
                } else {
                    Button(
                        onClick = { showFavoritesOnly = false },
                        colors = ButtonDefaults.buttonColors(containerColor = accent)
                    ) { Text("Toutes") }
                }
                if (showFavoritesOnly) {
                    Button(
                        onClick = { showFavoritesOnly = true },
                        colors = ButtonDefaults.buttonColors(containerColor = accent)
                    ) { Text("★ Favoris") }
                } else {
                    OutlinedButton(onClick = { showFavoritesOnly = true }) { Text("★ Favoris") }
                }
            }
            LazyColumn(
                state = listState,
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                items(visibleChannels, key = { it.id }) { channel ->
                    Surface(
                        onClick = { onChannelSelected(channel) },
                        color = if (visibleChannels.indexOf(channel) == selectedRow || channel.id == selectedChannelId) accent.copy(alpha = 0.35f) else panel,
                        shape = MaterialTheme.shapes.medium,
                        border = BorderStroke(
                            1.dp,
                            if (visibleChannels.indexOf(channel) == selectedRow || channel.id == selectedChannelId) accent else Color(0xFF303645)
                        )
                    ) {
                        Row(
                            Modifier.fillMaxWidth().padding(start = 10.dp, end = 2.dp, top = 7.dp, bottom = 7.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            AsyncImage(
                                model = channel.logo,
                                contentDescription = null,
                                modifier = Modifier.size(36.dp),
                                contentScale = ContentScale.Fit
                            )
                            Column(Modifier.weight(1f).padding(horizontal = 8.dp)) {
                                Text(channel.name, maxLines = 1, fontSize = 14.sp)
                                Text(channel.group.orEmpty(), maxLines = 1, color = Color.LightGray, fontSize = 11.sp)
                            }
                            TextButton(onClick = { onFavorite(channel) }) {
                                Text(if (channel.id in favorites) "★" else "☆", fontSize = 20.sp)
                            }
                        }
                    }
                }
            }
            if (showFavoritesOnly && visibleChannels.isEmpty()) {
                Text(
                    "Aucune chaîne favorite. Ajoutez-en avec ☆.",
                    color = Color.LightGray,
                    modifier = Modifier.padding(vertical = 12.dp)
                )
            }
            error?.let {
                Text(it, color = Color(0xFFFF7777), fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
            }
            }
        } else {
            Button(
                onClick = { showChannelPanel = true },
                modifier = Modifier.align(Alignment.TopStart).padding(24.dp)
            ) {
                Text("Chaînes et favoris")
            }
        }
    }
}

@Composable
private fun LoginScreen(
    identifier: String,
    onIdentifier: (String) -> Unit,
    password: String,
    onPassword: (String) -> Unit,
    loading: Boolean,
    error: String?,
    onLogin: () -> Unit
) {
    Surface(Modifier.fillMaxSize(), color = background) {
        Column(
            modifier = Modifier.fillMaxSize().padding(40.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Text("SNOT", fontSize = 42.sp, fontWeight = FontWeight.Bold)
            Text("Connexion à votre compte", color = Color.LightGray)
            Spacer(Modifier.height(24.dp))
            OutlinedTextField(identifier, onIdentifier, label = { Text("Téléphone ou adresse MAC") }, singleLine = true)
            Spacer(Modifier.height(10.dp))
            OutlinedTextField(
                password, onPassword, label = { Text("Mot de passe") },
                visualTransformation = PasswordVisualTransformation(), singleLine = true
            )
            error?.let { Text(it, color = Color(0xFFFF7777), modifier = Modifier.padding(12.dp)) }
            Spacer(Modifier.height(12.dp))
            Button(onClick = onLogin, enabled = !loading && identifier.isNotBlank() && password.isNotBlank()) {
                if (loading) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                else Text("Se connecter")
            }
        }
    }
}

@Composable
private fun ChannelGrid(
    channels: List<ChannelDto>,
    favorites: Set<String>,
    isAdmin: Boolean,
    onPlay: (ChannelDto) -> Unit,
    onFavorite: (ChannelDto) -> Unit
) {
    if (channels.isEmpty()) {
        EmptyMessage("Aucune chaîne disponible. Vérifiez la playlist et les droits du compte.")
        return
    }
    LazyVerticalGrid(
        columns = GridCells.Adaptive(190.dp),
        modifier = Modifier.fillMaxSize(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        items(channels, key = { it.id }) { channel ->
            Surface(
                onClick = { onPlay(channel) },
                shape = MaterialTheme.shapes.large,
                color = panel,
                border = BorderStroke(1.dp, Color(0xFF303645))
            ) {
                Column(Modifier.padding(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        AsyncImage(
                            model = channel.logo,
                            contentDescription = null,
                            modifier = Modifier.size(48.dp),
                            contentScale = ContentScale.Fit
                        )
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) {
                            Text(channel.name, fontWeight = FontWeight.SemiBold, maxLines = 2)
                            Text(channel.group.orEmpty(), color = Color.LightGray, fontSize = 12.sp, maxLines = 1)
                        }
                        if (!isAdmin) {
                            TextButton(onClick = { onFavorite(channel) }) {
                                Text(if (channel.id in favorites) "★" else "☆", fontSize = 20.sp)
                            }
                        }
                    }
                    Text("▶  Lire", color = Color(0xFFB8B1FF), modifier = Modifier.padding(top = 8.dp))
                }
            }
        }
    }
}

@Composable
private fun CatalogGrid(
    items: List<com.snotv.nativeapp.CatalogItemDto>,
    onSelect: (com.snotv.nativeapp.CatalogItemDto) -> Unit
) {
    if (items.isEmpty()) {
        EmptyMessage("Aucun contenu dans cette catégorie.")
        return
    }
    LazyVerticalGrid(
        columns = GridCells.Adaptive(170.dp),
        modifier = Modifier.fillMaxSize(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        items(items, key = { it.id }) { item ->
            Surface(
                onClick = { onSelect(item) },
                shape = MaterialTheme.shapes.large,
                color = panel,
                border = BorderStroke(1.dp, Color(0xFF303645))
            ) {
                Column {
                    AsyncImage(
                        model = item.logo,
                        contentDescription = item.title,
                        modifier = Modifier.fillMaxWidth().height(170.dp),
                        contentScale = ContentScale.Crop
                    )
                    Column(Modifier.padding(12.dp)) {
                        Text(item.title, fontWeight = FontWeight.SemiBold, maxLines = 2)
                        Text(listOfNotNull(item.group, item.year).joinToString(" · "), color = Color.LightGray, fontSize = 12.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun SeriesEpisodes(
    detail: SeriesDetailResponse,
    onBack: () -> Unit,
    onPlay: (com.snotv.nativeapp.EpisodeDto) -> Unit
) {
    Column(Modifier.fillMaxSize()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = onBack) { Text("← Séries") }
            Text(detail.title, fontSize = 24.sp, fontWeight = FontWeight.Bold)
        }
        detail.error?.let { Text(it, color = Color(0xFFFF7777)) }
        detail.plot?.let { Text(it, color = Color.LightGray, modifier = Modifier.padding(bottom = 10.dp)) }
        LazyColumn {
            detail.seasons.forEach { season ->
                item { Text("Saison ${season.season}", fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(vertical = 8.dp)) }
                items(season.episodes, key = { it.id }) { episode ->
                    OutlinedButton(
                        onClick = { onPlay(episode) },
                        modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp)
                    ) {
                        Text("Épisode ${episode.num} · ${episode.title}")
                    }
                }
            }
        }
    }
}

@Composable
private fun AdminPlaylists(
    playlists: List<PlaylistDto>,
    onAdd: () -> Unit,
    onRefresh: (PlaylistDto) -> Unit,
    onDelete: (PlaylistDto) -> Unit
) {
    Column(Modifier.fillMaxSize()) {
        Button(onClick = onAdd) { Text("Ajouter une playlist") }
        if (playlists.isEmpty()) EmptyMessage("Aucune playlist enregistrée.")
        LazyColumn {
            items(playlists, key = { it.id }) { playlist ->
                Surface(
                    color = panel,
                    shape = MaterialTheme.shapes.large,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp)
                ) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(playlist.name, fontWeight = FontWeight.Bold)
                            Text("${playlist.type} · ${playlist.channelCount} chaînes · ${playlist.movieCount} films · ${playlist.seriesCount} séries", color = Color.LightGray, fontSize = 12.sp)
                        }
                        TextButton(onClick = { onRefresh(playlist) }) { Text("Actualiser") }
                        TextButton(onClick = { onDelete(playlist) }) { Text("Supprimer", color = Color(0xFFFF7777)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun AdminClients(
    clients: List<ClientDto>,
    onAdd: () -> Unit,
    onAction: (ClientDto, String) -> Unit,
    onResetPassword: (ClientDto) -> Unit,
    onChannels: (ClientDto) -> Unit
) {
    Column(Modifier.fillMaxSize()) {
        Button(onClick = onAdd) { Text("Créer un compte client") }
        if (clients.isEmpty()) EmptyMessage("Aucun compte client.")
        LazyColumn {
            items(clients, key = { it.id }) { client ->
                Surface(color = panel, shape = MaterialTheme.shapes.large, modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
                    Column(Modifier.padding(14.dp)) {
                        Text(client.name?.ifBlank { client.phone } ?: client.phone, fontWeight = FontWeight.Bold)
                        Text("${client.phone} · ${client.channelCount} chaînes · ${if (client.vodEnabled) "VOD activée" else "VOD désactivée"}", color = Color.LightGray, fontSize = 12.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            TextButton(onClick = { onChannels(client) }) { Text("Chaînes") }
                            TextButton(onClick = { onAction(client, "months") }) { Text("+1 mois") }
                            TextButton(onClick = { onAction(client, "test24h") }) { Text("Test 24 h") }
                            TextButton(onClick = { onAction(client, "vod") }) { Text("VOD") }
                            TextButton(onClick = { onResetPassword(client) }) { Text("Mot de passe") }
                            TextButton(onClick = { onAction(client, "delete") }) { Text("Supprimer", color = Color(0xFFFF7777)) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AdminPrograms(
    programs: List<ProgramDto>,
    onAdd: () -> Unit,
    onEdit: (ProgramDto) -> Unit,
    onDelete: (ProgramDto) -> Unit
) {
    Column(Modifier.fillMaxSize()) {
        Button(onClick = onAdd) { Text("Créer un pack de chaînes") }
        if (programs.isEmpty()) EmptyMessage("Aucun pack enregistré.")
        LazyColumn {
            items(programs, key = { it.id }) { program ->
                Surface(
                    color = panel,
                    shape = MaterialTheme.shapes.large,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp)
                ) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(program.name, fontWeight = FontWeight.Bold)
                            Text("${program.channels.size} chaîne(s)", color = Color.LightGray, fontSize = 12.sp)
                        }
                        TextButton(onClick = { onEdit(program) }) { Text("Modifier") }
                        TextButton(onClick = { onDelete(program) }) { Text("Supprimer", color = Color(0xFFFF7777)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun AdminSessions(
    sessions: List<SessionDto>,
    onRevoke: (SessionDto) -> Unit,
    onRevokeOthers: () -> Unit
) {
    Column(Modifier.fillMaxSize()) {
        Button(onClick = onRevokeOthers) { Text("Révoquer les autres sessions") }
        if (sessions.isEmpty()) EmptyMessage("Aucune session web active.")
        LazyColumn {
            items(sessions, key = { it.jti }) { session ->
                Surface(color = panel, shape = MaterialTheme.shapes.large, modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(session.device ?: "Appareil inconnu", fontWeight = FontWeight.Bold)
                            Text("${session.ip ?: "IP inconnue"} · ${session.createdAt.orEmpty()}", color = Color.LightGray, fontSize = 12.sp)
                        }
                        if (session.current) {
                            Text("Session actuelle", color = Color(0xFFB8B1FF))
                        } else {
                            TextButton(onClick = { onRevoke(session) }) { Text("Révoquer") }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ProgramDialog(
    name: String,
    onName: (String) -> Unit,
    channels: List<ChannelDto>,
    selected: Set<String>,
    onToggle: (String) -> Unit,
    busy: Boolean,
    onDismiss: () -> Unit,
    onSave: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Pack de chaînes") },
        text = {
            Column {
                Field("Nom", name, onName)
                Text("${selected.size} chaînes sélectionnées", color = Color.LightGray)
                LazyColumn(Modifier.height(340.dp)) {
                    items(channels, key = { it.url ?: it.id }) { channel ->
                        val url = channel.url ?: return@items
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            androidx.compose.material3.Checkbox(
                                checked = url in selected,
                                onCheckedChange = { onToggle(url) }
                            )
                            Text(channel.name, modifier = Modifier.weight(1f), maxLines = 1)
                        }
                    }
                }
            }
        },
        confirmButton = { Button(onClick = onSave, enabled = !busy && name.isNotBlank()) { Text("Enregistrer") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Annuler") } }
    )
}

@Composable
private fun ChannelAssignments(
    client: ClientDto,
    channels: List<ChannelDto>,
    assigned: Set<String>,
    onToggle: (String) -> Unit,
    onBack: () -> Unit,
    onSave: () -> Unit
) {
    Column(Modifier.fillMaxSize()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = onBack) { Text("← Retour") }
            Text("Chaînes de ${client.name ?: client.phone}", fontWeight = FontWeight.Bold, fontSize = 20.sp)
            Spacer(Modifier.weight(1f))
            Button(onClick = onSave) { Text("Enregistrer (${assigned.size})") }
        }
        LazyColumn {
            items(channels, key = { it.url ?: it.id }) { channel ->
                val url = channel.url ?: return@items
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    androidx.compose.material3.Checkbox(checked = url in assigned, onCheckedChange = { onToggle(url) })
                    Text(channel.name, modifier = Modifier.weight(1f))
                    Text(channel.group.orEmpty(), color = Color.LightGray, fontSize = 12.sp)
                }
            }
        }
    }
}

@Composable
private fun PlaylistDialog(
    type: String,
    onType: (String) -> Unit,
    name: String,
    onName: (String) -> Unit,
    server: String,
    onServer: (String) -> Unit,
    username: String,
    onUsername: (String) -> Unit,
    password: String,
    onPassword: (String) -> Unit,
    url: String,
    onUrl: (String) -> Unit,
    text: String,
    onText: (String) -> Unit,
    busy: Boolean,
    onDismiss: () -> Unit,
    onSave: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Ajouter une playlist") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    listOf("api", "url", "text").forEach { kind ->
                        TextButton(onClick = { onType(kind) }) {
                            Text(if (kind == type) "● ${kind.uppercase()}" else kind.uppercase())
                        }
                    }
                }
                Field("Nom", name, onName)
                when (type) {
                    "api" -> {
                        Field("Serveur Xtream", server, onServer)
                        Field("Identifiant", username, onUsername)
                        Field("Mot de passe", password, onPassword, secret = true)
                    }
                    "url" -> Field("URL M3U", url, onUrl)
                    else -> Field("Contenu M3U", text, onText, lines = 4)
                }
            }
        },
        confirmButton = { Button(onClick = onSave, enabled = !busy) { Text(if (busy) "Import…" else "Ajouter et importer") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Annuler") } }
    )
}

@Composable
private fun ClientDialog(
    name: String,
    onName: (String) -> Unit,
    email: String,
    onEmail: (String) -> Unit,
    phone: String,
    onPhone: (String) -> Unit,
    password: String,
    onPassword: (String) -> Unit,
    months: String,
    onMonths: (String) -> Unit,
    busy: Boolean,
    onDismiss: () -> Unit,
    onSave: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Créer un compte client") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Field("Nom", name, onName)
                Field("E-mail", email, onEmail)
                Field("Téléphone", phone, onPhone)
                Field("Mot de passe (6 caractères min.)", password, onPassword, secret = true)
                Field("Durée en mois (1 à 12)", months, onMonths)
            }
        },
        confirmButton = { Button(onClick = onSave, enabled = !busy) { Text("Créer") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Annuler") } }
    )
}

@Composable
private fun Field(
    label: String,
    value: String,
    onValue: (String) -> Unit,
    secret: Boolean = false,
    lines: Int = 1
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValue,
        label = { Text(label) },
        singleLine = lines == 1,
        minLines = lines,
        visualTransformation = if (secret) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
        modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp)
    )
}

@Composable
private fun EmptyMessage(message: String) {
    Box(Modifier.fillMaxSize().padding(30.dp), contentAlignment = Alignment.Center) {
        Text(message, color = Color.LightGray, fontSize = 18.sp)
    }
}
