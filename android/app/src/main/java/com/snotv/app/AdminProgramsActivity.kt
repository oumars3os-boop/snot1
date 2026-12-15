package com.snotv.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import android.webkit.CookieManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

private val Background = Color(0xFF0A0A0C)
private val CardSurface = Color(0xFF17171A)
private val FieldBackground = Color(0xFF0E0E11)
private val FieldBorder = Color(0xFF2C2C33)
private val Accent = Color(0xFF5B4FE9)
private val Danger = Color(0xFFE5484D)
private val TextSecondary = Color(0xFF9A9AA3)

private data class AdminChannel(
    val name: String,
    val group: String?,
    val url: String
)

private data class SavedProgramme(
    val id: Int,
    val name: String,
    val channels: List<String>
)

private data class AdminSnapshot(
    val programmes: List<SavedProgramme>,
    val channels: List<AdminChannel>
)

class AdminProgramsActivity : ComponentActivity() {
    private val backHandler = Handler(Looper.getMainLooper())
    private var backHoldTriggered = false
    private val backHoldRelease = Runnable {
        backHoldTriggered = true
        // Retour maintenu 30 s : on rend la main à l'écran principal, qui libère le mode launcher.
        val release = Intent(this, MainActivity::class.java)
        release.putExtra(MainActivity.EXTRA_RELEASE_LAUNCHER, true)
        release.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        startActivity(release)
        finish()
    }

    // Le maintien de 30 s sur Retour fonctionne à tout moment, y compris dans cet écran.
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_BACK) {
            if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                backHoldTriggered = false
                backHandler.removeCallbacks(backHoldRelease)
                backHandler.postDelayed(backHoldRelease, 30000L)
            } else if (event.action == KeyEvent.ACTION_UP) {
                backHandler.removeCallbacks(backHoldRelease)
                if (backHoldTriggered) {
                    backHoldTriggered = false
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onDestroy() {
        backHandler.removeCallbacks(backHoldRelease)
        super.onDestroy()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(background = Background, surface = CardSurface)) {
                AdminProgramsScreen(
                    pageUrl = intent.getStringExtra(EXTRA_PAGE_URL),
                    onSaved = { setResult(Activity.RESULT_OK) }
                )
            }
        }
    }

    companion object {
        const val EXTRA_PAGE_URL = "admin_page_url"
    }
}

private class AdminProgramsRepository(pageUrl: String) {
    private val origin: String
    private val cookie: String

    init {
        val page = Uri.parse(pageUrl)
        require(page.scheme == "https" && !page.host.isNullOrBlank() && page.userInfo == null) {
            "L’adresse de l’espace admin n’est pas sécurisée."
        }
        origin = Uri.Builder()
            .scheme(page.scheme)
            .encodedAuthority(page.encodedAuthority)
            .build()
            .toString()
        cookie = CookieManager.getInstance().getCookie(origin)
            ?: throw IOException("Session admin introuvable. Reconnectez-vous puis réessayez.")
    }

    suspend fun load(): AdminSnapshot = withContext(Dispatchers.IO) {
        val groupsJson = request("/api/groups", "GET")
        val channelsJson = request("/api/groups/channels", "GET")
        val groups = groupsJson.getJSONArray("groups")
        val channels = channelsJson.getJSONArray("channels")

        AdminSnapshot(
            programmes = List(groups.length()) { index ->
                val group = groups.getJSONObject(index)
                SavedProgramme(
                    id = group.getInt("id"),
                    name = group.getString("name"),
                    channels = group.getJSONArray("channels").toStringList()
                )
            },
            channels = List(channels.length()) { index ->
                val channel = channels.getJSONObject(index)
                AdminChannel(
                    name = channel.getString("name"),
                    group = channel.optString("group").takeIf { it.isNotBlank() && it != "null" },
                    url = channel.getString("url")
                )
            }
        )
    }

    suspend fun save(id: Int?, name: String, channels: Set<String>) = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("name", name.trim())
            .put("channels", JSONArray(channels.toList()))
        val path = if (id == null) "/api/groups" else "/api/groups/$id"
        request(path, if (id == null) "POST" else "PUT", body)
    }

    suspend fun delete(id: Int) = withContext(Dispatchers.IO) {
        request("/api/groups/$id", "DELETE")
    }

    private fun request(path: String, method: String, body: JSONObject? = null): JSONObject {
        val connection = URL("$origin$path").openConnection() as HttpURLConnection
        connection.requestMethod = method
        connection.connectTimeout = 12_000
        connection.readTimeout = 20_000
        connection.useCaches = false
        connection.instanceFollowRedirects = false
        connection.setRequestProperty("Accept", "application/json")
        connection.setRequestProperty("Cookie", cookie)
        try {
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                connection.outputStream.bufferedWriter(Charsets.UTF_8).use { it.write(body.toString()) }
            }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val responseText = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            if (status !in 200..299) {
                val message = try {
                    JSONObject(responseText).optString("error").takeIf { it.isNotBlank() }
                } catch (_: org.json.JSONException) {
                    null
                }
                throw IOException(message ?: "Erreur serveur ($status).")
            }
            return if (responseText.isBlank()) JSONObject() else JSONObject(responseText)
        } finally {
            connection.disconnect()
        }
    }

    private fun JSONArray.toStringList(): List<String> =
        List(length()) { index -> getString(index) }
}

@Composable
private fun AdminProgramsScreen(pageUrl: String?, onSaved: () -> Unit) {
    var repository by remember { mutableStateOf<AdminProgramsRepository?>(null) }
    var snapshot by remember { mutableStateOf<AdminSnapshot?>(null) }
    var programmeName by remember { mutableStateOf("") }
    var selectedChannels by remember { mutableStateOf(setOf<String>()) }
    var editingId by remember { mutableStateOf<Int?>(null) }
    var search by remember { mutableStateOf("") }
    var selectedGroup by remember { mutableStateOf<String?>(null) }
    var deleting by remember { mutableStateOf<SavedProgramme?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(true) }
    var saving by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    LaunchedEffect(pageUrl) {
        try {
            if (pageUrl.isNullOrBlank()) throw IOException("Impossible de retrouver la page admin.")
            val api = AdminProgramsRepository(pageUrl)
            repository = api
            snapshot = api.load()
        } catch (cause: Exception) {
            error = cause.message ?: "Impossible de charger les données admin."
        } finally {
            loading = false
        }
    }

    val channels = snapshot?.channels.orEmpty()
    val programmes = snapshot?.programmes.orEmpty()
    val channelGroups = channels.mapNotNull { it.group }.distinct().sorted()
    val matchingChannels = channels.filter { channel ->
        val matchesGroup = selectedGroup == null || channel.group == selectedGroup
        val matchesSearch = search.isBlank() ||
            channel.name.contains(search, ignoreCase = true) ||
            channel.group.orEmpty().contains(search, ignoreCase = true)
        matchesGroup && matchesSearch
    }
    val filteredChannels = matchingChannels.take(150)

    fun saveProgramme() {
        val api = repository ?: return
        if (programmeName.isBlank()) return
        scope.launch {
            saving = true
            error = null
            try {
                api.save(editingId, programmeName, selectedChannels)
                onSaved()
                programmeName = ""
                selectedChannels = emptySet()
                editingId = null
                snapshot = api.load()
            } catch (cause: Exception) {
                error = cause.message ?: "Impossible d’enregistrer le programme."
            } finally {
                saving = false
            }
        }
    }

    fun deleteProgramme(programme: SavedProgramme) {
        val api = repository ?: return
        scope.launch {
            saving = true
            error = null
            try {
                api.delete(programme.id)
                onSaved()
                if (editingId == programme.id) {
                    editingId = null
                    programmeName = ""
                    selectedChannels = emptySet()
                }
                snapshot = api.load()
            } catch (cause: Exception) {
                error = cause.message ?: "Impossible de supprimer le programme."
            } finally {
                saving = false
                deleting = null
            }
        }
    }

    Surface(modifier = Modifier.fillMaxSize(), color = Background) {
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
        ) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(vertical = 16.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    Modifier
                        .size(42.dp)
                        .background(Accent, RoundedCornerShape(12.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    Text("▶", color = Color.White, fontSize = 17.sp)
                }
                Column(Modifier.padding(start = 10.dp)) {
                    Text("SNOT", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                    Text("ADMINISTRATEUR", color = Color(0xFFD9A62E), fontSize = 9.sp, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.weight(1f))
                OutlinedButton(
                    onClick = { (context as? Activity)?.finish() },
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, FieldBorder),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 7.dp)
                ) {
                    Text("Fermer", color = Color.White, fontSize = 13.sp)
                }
            }

            Text("Mes programmes", color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(6.dp))
            Text(
                "Créez des packs de chaînes réutilisables lors de la création d'un compte client.",
                color = TextSecondary,
                fontSize = 14.sp
            )
            Spacer(Modifier.height(18.dp))

            Surface(color = CardSurface, shape = RoundedCornerShape(18.dp)) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            if (editingId == null) "Créer un programme" else "Modifier un programme",
                            color = Color.White,
                            fontSize = 19.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.weight(1f)
                        )
                        if (editingId != null) {
                            TextButton(onClick = {
                                editingId = null
                                programmeName = ""
                                selectedChannels = emptySet()
                            }) {
                                Text("Annuler", color = TextSecondary)
                            }
                        }
                    }

                    AdminTextField(
                        value = programmeName,
                        onValueChange = { programmeName = it.take(100) },
                        placeholder = "Nom du programme"
                    )

                    Text(
                        "${selectedChannels.size} chaîne(s) sélectionnée(s)",
                        color = TextSecondary,
                        fontSize = 13.sp
                    )
                    error?.let { Text(it, color = Danger, fontSize = 13.sp) }

                    AdminTextField(
                        value = search,
                        onValueChange = { search = it },
                        placeholder = "Rechercher une chaîne ou un groupe"
                    )

                    Row(
                        Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        GroupFilter(
                            name = "Tous",
                            active = selectedGroup == null,
                            onClick = { selectedGroup = null }
                        )
                        channelGroups.forEach { group ->
                            GroupFilter(
                                name = group,
                                active = selectedGroup == group,
                                onClick = { selectedGroup = if (selectedGroup == group) null else group }
                            )
                        }
                    }

                    if (loading) {
                        Box(Modifier.fillMaxWidth().height(80.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = Accent)
                        }
                    } else if (channels.isEmpty()) {
                        Text("Aucune chaîne disponible.", color = TextSecondary, fontSize = 13.sp)
                    } else {
                        LazyVerticalGrid(
                            columns = GridCells.Fixed(3),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(max = 300.dp)
                                .background(FieldBackground, RoundedCornerShape(12.dp))
                                .border(1.dp, FieldBorder, RoundedCornerShape(12.dp))
                                .padding(8.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            itemsIndexed(filteredChannels, key = { _, channel -> channel.url }) { index, channel ->
                                ChannelTile(
                                    channel = channel,
                                    index = index,
                                    selected = channel.url in selectedChannels,
                                    onClick = {
                                        selectedChannels = if (channel.url in selectedChannels) {
                                            selectedChannels - channel.url
                                        } else {
                                            selectedChannels + channel.url
                                        }
                                    }
                                )
                            }
                        }
                        if (filteredChannels.isEmpty()) {
                            Text(
                                "Aucune chaîne ne correspond à la recherche.",
                                color = TextSecondary,
                                fontSize = 13.sp
                            )
                        }
                        if (matchingChannels.size > filteredChannels.size) {
                            Text(
                                "150 résultats maximum. Précisez votre recherche.",
                                color = TextSecondary,
                                fontSize = 12.sp
                            )
                        }
                    }

                    Button(
                        onClick = ::saveProgramme,
                        enabled = !loading && !saving && programmeName.isNotBlank(),
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Accent)
                    ) {
                        Text(if (saving) "Enregistrement…" else if (editingId == null) "Créer le programme" else "Enregistrer")
                    }
                }
            }

            Spacer(Modifier.height(22.dp))
            Text(
                "Programmes enregistrés (${programmes.size})",
                color = Color.White,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold
            )
            Spacer(Modifier.height(10.dp))
            programmes.forEach { programme ->
                Surface(
                    modifier = Modifier.padding(bottom = 9.dp),
                    color = CardSurface,
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(programme.name, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            Text("${programme.channels.size} chaîne(s)", color = TextSecondary, fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = {
                                editingId = programme.id
                                programmeName = programme.name
                                selectedChannels = programme.channels.toSet()
                                search = ""
                                selectedGroup = null
                            },
                            shape = RoundedCornerShape(9.dp),
                            border = BorderStroke(1.dp, FieldBorder),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp)
                        ) {
                            Text("Modifier", color = Color.White, fontSize = 12.sp)
                        }
                        Spacer(Modifier.width(6.dp))
                        OutlinedButton(
                            onClick = { deleting = programme },
                            shape = RoundedCornerShape(9.dp),
                            border = BorderStroke(1.dp, Danger),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp)
                        ) {
                            Text("Supprimer", color = Danger, fontSize = 12.sp)
                        }
                    }
                }
            }
            if (programmes.isEmpty() && !loading) {
                Text("Aucun programme pour le moment.", color = TextSecondary, fontSize = 14.sp)
            }

            Spacer(Modifier.height(24.dp))
        }
    }

    deleting?.let { programme ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text("Supprimer le programme ?") },
            text = { Text("Le programme « ${programme.name} » sera supprimé.") },
            confirmButton = {
                TextButton(onClick = { deleteProgramme(programme) }, enabled = !saving) {
                    Text("Supprimer", color = Danger)
                }
            },
            dismissButton = {
                TextButton(onClick = { deleting = null }) {
                    Text("Annuler")
                }
            }
        )
    }
}

@Composable
private fun AdminTextField(value: String, onValueChange: (String) -> Unit, placeholder: String) {
    TextField(
        value = value,
        onValueChange = onValueChange,
        placeholder = { Text(placeholder, color = TextSecondary, fontSize = 14.sp) },
        singleLine = true,
        shape = RoundedCornerShape(11.dp),
        colors = TextFieldDefaults.colors(
            focusedContainerColor = FieldBackground,
            unfocusedContainerColor = FieldBackground,
            focusedIndicatorColor = Color.Transparent,
            unfocusedIndicatorColor = Color.Transparent,
            cursorColor = Accent,
            focusedTextColor = Color.White,
            unfocusedTextColor = Color.White
        ),
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, FieldBorder, RoundedCornerShape(11.dp))
    )
}

@Composable
private fun GroupFilter(name: String, active: Boolean, onClick: () -> Unit) {
    OutlinedButton(
        onClick = onClick,
        shape = RoundedCornerShape(999.dp),
        border = BorderStroke(1.dp, if (active) Accent else FieldBorder),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = if (active) Accent.copy(alpha = 0.18f) else Color.Transparent
        ),
        contentPadding = PaddingValues(horizontal = 11.dp, vertical = 4.dp)
    ) {
        Text(name, color = if (active) Color.White else TextSecondary, fontSize = 11.sp, maxLines = 1)
    }
}

@Composable
private fun ChannelTile(channel: AdminChannel, index: Int, selected: Boolean, onClick: () -> Unit) {
    val hue = (index * 47) % 360
    Column(
        Modifier
            .aspectRatio(0.9f)
            .clickable(onClick = onClick)
            .background(if (selected) Accent.copy(alpha = 0.2f) else CardSurface, RoundedCornerShape(9.dp))
            .border(1.dp, if (selected) Accent else FieldBorder, RoundedCornerShape(9.dp))
            .padding(6.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .background(
                    Brush.linearGradient(
                        listOf(
                            Color.hsl(hue.toFloat(), 0.45f, 0.22f),
                            Color.hsl(((hue + 40) % 360).toFloat(), 0.55f, 0.34f)
                        )
                    ),
                    RoundedCornerShape(6.dp)
                ),
            contentAlignment = Alignment.Center
        ) {
            Text(if (selected) "✓" else "▶", color = Color.White, fontSize = 14.sp)
        }
        Spacer(Modifier.height(4.dp))
        Text(
            channel.name,
            color = if (selected) Color.White else TextSecondary,
            fontSize = 9.sp,
            lineHeight = 11.sp,
            maxLines = 2,
            textAlign = TextAlign.Center
        )
    }
}
