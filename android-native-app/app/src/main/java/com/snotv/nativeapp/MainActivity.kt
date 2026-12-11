package com.snot.admin

/*
 * Gradle requis : Compose activé, Compose BOM, material3 et activity-compose.
 * minSdk 24.
 */

import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalConfiguration
import kotlinx.coroutines.delay

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                background = SnotColors.background,
                surface = SnotColors.surface,
                primary = SnotColors.accent,
                onBackground = Color.White,
                onSurface = Color.White
            )) {
                SnotAdminApp()
            }
        }
    }
}

private object SnotColors {
    val background = Color(0xFF0A0A0C)
    val surface = Color(0xFF17171A)
    val field = Color(0xFF0E0E11)
    val border = Color(0xFF2C2C33)
    val accent = Color(0xFF5B4FE9)
    val gold = Color(0xFFD9A62E)
    val danger = Color(0xFFE5484D)
    val secondary = Color(0xFF9A9AA3)
    val navIndicator = Color(0xFF3A3A40)
    val systemNav = Color(0xFF8E8E96)
}

data class Programme(val id: Long, val nom: String, val chaines: List<String>)

private data class Dossier(val nom: String, val chaines: List<String>)

private val CATALOGUE = listOf(
    "Canal+ Cinéma", "Canal+ Sport", "Canal+ Docs", "Canal+ Séries",
    "beIN Sports 1", "beIN Sports 2", "beIN Sports 3", "RMC Sport 1",
    "TF1", "France 2", "France 3", "M6", "C8", "W9", "TMC",
    "Ciné+ Frisson", "OCS Max", "Paramount+", "National Geographic",
    "Discovery", "E! Entertainment", "MTV", "Cartoon Network",
    "Nickelodeon", "Disney Channel", "RMC Découverte"
)

private val DOSSIERS = listOf(
    Dossier("Cinéma", listOf("Canal+ Cinéma", "Canal+ Docs", "Ciné+ Frisson", "OCS Max", "Paramount+")),
    Dossier("Sport", listOf("Canal+ Sport", "beIN Sports 1", "beIN Sports 2", "beIN Sports 3", "RMC Sport 1")),
    Dossier("Infos", listOf("TF1", "France 2", "France 3")),
    Dossier("Divertissement", listOf("M6", "C8", "W9", "TMC", "E! Entertainment", "MTV")),
    Dossier("Documentaires", listOf("National Geographic", "Discovery", "RMC Découverte")),
    Dossier("Enfants", listOf("Cartoon Network", "Nickelodeon", "Disney Channel"))
)

@Composable
fun SnotAdminApp() {
    var page by remember { mutableStateOf("accueil") }
    var activeTab by remember { mutableStateOf("Mes programmes") }
    var listeVisible by remember { mutableStateOf(false) }
    var programmeNom by remember { mutableStateOf("") }
    var formulaireOuvert by remember { mutableStateOf(false) }
    var editingId by remember { mutableStateOf<Long?>(null) }
    var selectedChannels by remember { mutableStateOf(setOf<String>()) }
    var nextId by remember { mutableLongStateOf(2L) }
    val programmes = remember {
        mutableStateListOf(Programme(1L, "canal+", listOf("Canal+ Cinéma", "Canal+ Sport")))
    }
    val context = LocalContext.current

    fun resetForm() {
        programmeNom = ""
        formulaireOuvert = false
        editingId = null
        selectedChannels = emptySet()
    }

    fun returnHome(message: String? = null) {
        resetForm()
        activeTab = "Mes programmes"
        page = "accueil"
        message?.let { Toast.makeText(context, it, Toast.LENGTH_SHORT).show() }
    }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = SnotColors.background
    ) {
        if (page == "tv") {
            PageProgrammeTV(
                programmeNom = programmeNom,
                onNomChange = { programmeNom = it },
                formulaireOuvert = formulaireOuvert,
                onToggleForm = { formulaireOuvert = true },
                isEditing = editingId != null,
                selectedChannels = selectedChannels,
                onSelectionChange = { selectedChannels = it },
                onBack = { returnHome() },
                onSave = {
                    val channels = selectedChannels.toList()
                    val id = editingId
                    if (id == null) {
                        if (programmeNom.isNotBlank()) {
                            programmes.add(Programme(nextId++, programmeNom.trim(), channels))
                            selectedChannels = emptySet()
                            programmeNom = ""
                            Toast.makeText(context, "Enregistré : ${channels.size} chaîne(s)", Toast.LENGTH_SHORT).show()
                        }
                    } else {
                        val index = programmes.indexOfFirst { it.id == id }
                        if (index >= 0) {
                            val current = programmes[index]
                            programmes[index] = current.copy(
                                nom = programmeNom.trim().ifEmpty { current.nom },
                                chaines = (current.chaines + channels).distinct()
                            )
                        }
                        selectedChannels = emptySet()
                        Toast.makeText(context, "Enregistré : ${channels.size} chaîne(s)", Toast.LENGTH_SHORT).show()
                    }
                },
                onFinish = {
                    val id = editingId
                    if (id == null) {
                        if (programmeNom.isNotBlank()) {
                            programmes.add(
                                Programme(nextId++, programmeNom.trim(), selectedChannels.toList().distinct())
                            )
                        }
                        returnHome("Programme ajouté")
                    } else {
                        val index = programmes.indexOfFirst { it.id == id }
                        if (index >= 0) {
                            val current = programmes[index]
                            programmes[index] = current.copy(
                                nom = programmeNom.trim().ifEmpty { current.nom },
                                chaines = (current.chaines + selectedChannels).distinct()
                            )
                        }
                        returnHome("Programme modifié")
                    }
                }
            )
        } else {
            PageAccueil(
                activeTab = activeTab,
                onTabSelected = { activeTab = it },
                programmes = programmes,
                listeVisible = listeVisible,
                onToggleList = { listeVisible = !listeVisible },
                onCreate = {
                    resetForm()
                    page = "tv"
                },
                onEdit = { programme ->
                    editingId = programme.id
                    programmeNom = programme.nom
                    selectedChannels = programme.chaines.toSet()
                    formulaireOuvert = true
                    page = "tv"
                },
                onDelete = { programme -> programmes.remove(programme) },
                onLogout = {
                    Toast.makeText(context, "Déconnexion (démo)", Toast.LENGTH_SHORT).show()
                }
            )
        }
    }
}

@Composable
private fun PageAccueil(
    activeTab: String,
    onTabSelected: (String) -> Unit,
    programmes: List<Programme>,
    listeVisible: Boolean,
    onToggleList: () -> Unit,
    onCreate: () -> Unit,
    onEdit: (Programme) -> Unit,
    onDelete: (Programme) -> Unit,
    onLogout: () -> Unit
) {
    val scrollState = rememberScrollState()

    LaunchedEffect(listeVisible) {
        if (listeVisible) {
            delay(80)
            scrollState.animateScrollTo(scrollState.maxValue)
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(scrollState)
                .padding(horizontal = 18.dp)
        ) {
            Spacer(Modifier.height(18.dp))
            Header(onLogout)
            Spacer(Modifier.height(22.dp))
            NavTabs(activeTab, onTabSelected)
            Spacer(Modifier.height(26.dp))

            if (activeTab != "Mes programmes") {
                Text(
                    text = "Écran « $activeTab » (démo)",
                    color = Color.White,
                    fontSize = 24.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(vertical = 32.dp)
                )
            } else {
                Text(
                    "Mes programmes",
                    color = Color.White,
                    fontSize = 28.sp,
                    fontWeight = FontWeight.Bold
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    "Créez des packs de chaînes réutilisables lors de la création d'un compte client.",
                    color = SnotColors.secondary,
                    fontSize = 14.sp,
                    lineHeight = 20.sp
                )
                Spacer(Modifier.height(22.dp))
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(20.dp))
                        .background(SnotColors.surface)
                        .padding(20.dp)
                ) {
                    Text(
                        "Créer un programme",
                        color = Color.White,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(15.dp))
                    SmallPrimaryButton("Programme TV", onCreate)
                }
                if (listeVisible) {
                    Spacer(Modifier.height(26.dp))
                    Text(
                        "Programmes enregistrés (${programmes.size})",
                        color = Color.White,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(12.dp))
                    programmes.forEach { programme ->
                        ProgrammeRow(programme, onEdit, onDelete)
                        Spacer(Modifier.height(9.dp))
                    }
                }
                Spacer(Modifier.height(18.dp))
                OutlinedButton(
                    onClick = onToggleList,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    shape = RoundedCornerShape(12.dp),
                    border = androidx.compose.foundation.BorderStroke(1.dp, SnotColors.accent),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = SnotColors.accent.copy(alpha = 0.14f),
                        contentColor = Color.White
                    )
                ) {
                    Text("Liste de programmes", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                }
            }
            Spacer(Modifier.height(20.dp))
        }
        SystemNavBar()
    }
}

@Composable
private fun ProgrammeRow(
    programme: Programme,
    onEdit: (Programme) -> Unit,
    onDelete: (Programme) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(SnotColors.surface)
            .padding(horizontal = 13.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                programme.nom,
                color = Color.White,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                "${programme.chaines.size} chaîne(s)",
                color = SnotColors.secondary,
                fontSize = 11.sp
            )
        }
        SmallOutlineButton("Modifier", SnotColors.secondary, onClick = { onEdit(programme) })
        Spacer(Modifier.width(6.dp))
        SmallOutlineButton("Supprimer", SnotColors.danger, onClick = { onDelete(programme) })
    }
}

@Composable
private fun PageProgrammeTV(
    programmeNom: String,
    onNomChange: (String) -> Unit,
    formulaireOuvert: Boolean,
    onToggleForm: () -> Unit,
    isEditing: Boolean,
    selectedChannels: Set<String>,
    onSelectionChange: (Set<String>) -> Unit,
    onBack: () -> Unit,
    onSave: () -> Unit,
    onFinish: () -> Unit
) {
    var folderQuery by remember { mutableStateOf("") }
    var channelQuery by remember { mutableStateOf("") }
    var activeFolder by remember { mutableStateOf<String?>(null) }
    val visibleFolders = DOSSIERS.filter { it.nom.contains(folderQuery, ignoreCase = true) }
    val folderChannels = DOSSIERS.firstOrNull { it.nom == activeFolder }?.chaines
    val availableChannels = (folderChannels ?: CATALOGUE)
        .filter { it.contains(channelQuery, ignoreCase = true) }

    Column(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
        ) {
            Spacer(Modifier.height(14.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                SmallOutlineButton("← Retour", SnotColors.secondary, onClick = onBack)
                Spacer(Modifier.width(14.dp))
                Text(
                    "Programme TV",
                    color = Color.White,
                    fontSize = 24.sp,
                    fontWeight = FontWeight.Bold
                )
            }
            Spacer(Modifier.height(17.dp))

            if (!formulaireOuvert) {
                SmallPrimaryButton("Ajouter programme", onToggleForm)
            } else {
                SmallPrimaryButton(
                    when {
                        programmeNom.isBlank() -> "Ajouter programme"
                        isEditing -> "Terminer"
                        else -> "Ajouter"
                    },
                    onClick = {
                        if (programmeNom.isNotBlank()) onFinish() else onToggleForm()
                    }
                )
                Spacer(Modifier.height(12.dp))
                ChampTexte(
                    value = programmeNom,
                    onValueChange = onNomChange,
                    placeholder = "Nom du programme"
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    "${selectedChannels.size} chaîne(s) sélectionnée(s)",
                    color = SnotColors.secondary,
                    fontSize = 13.sp
                )
                if (selectedChannels.isNotEmpty()) {
                    Spacer(Modifier.height(8.dp))
                    SmallOutlineButton(
                        "Enregistrer",
                        SnotColors.accent,
                        enabled = isEditing || programmeNom.isNotBlank(),
                        onClick = onSave
                    )
                }
            }

            Spacer(Modifier.height(21.dp))
            Text(
                "Dossiers de chaînes",
                color = Color.White,
                fontSize = 19.sp,
                fontWeight = FontWeight.Bold
            )
            Spacer(Modifier.height(10.dp))
            ChampTexte(
                value = folderQuery,
                onValueChange = { folderQuery = it },
                placeholder = "Rechercher un dossier"
            )
            Spacer(Modifier.height(8.dp))
            visibleFolders.forEach { folder ->
                val isActive = activeFolder == folder.nom
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 3.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (isActive) SnotColors.accent.copy(alpha = 0.14f) else SnotColors.surface)
                        .border(
                            1.dp,
                            if (isActive) SnotColors.accent else SnotColors.border,
                            RoundedCornerShape(14.dp)
                        )
                        .clickable {
                            activeFolder = if (isActive) null else folder.nom
                            channelQuery = ""
                        }
                        .padding(horizontal = 13.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        "📁 ${folder.nom} (${folder.chaines.size} chaîne(s))",
                        color = Color.White,
                        fontSize = 13.sp,
                        modifier = Modifier.weight(1f)
                    )
                    Text(
                        if (isActive) "▼ voir en bas" else "▶",
                        color = if (isActive) SnotColors.accent else SnotColors.secondary,
                        fontSize = 11.sp
                    )
                }
            }

            Spacer(Modifier.height(20.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        activeFolder?.let { "Chaînes du dossier « $it »" } ?: "Chaînes disponibles",
                        color = Color.White,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        "${selectedChannels.size} chaîne(s) cochée(s)",
                        color = SnotColors.secondary,
                        fontSize = 11.sp
                    )
                }
                if (activeFolder != null) {
                    SmallOutlineButton("✕ tout afficher", SnotColors.secondary) {
                        activeFolder = null
                        channelQuery = ""
                    }
                }
            }
            Spacer(Modifier.height(9.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                SmallOutlineButton("Tout cocher", SnotColors.accent) {
                    onSelectionChange(selectedChannels + availableChannels)
                }
                SmallOutlineButton("Tout décocher", SnotColors.secondary) {
                    onSelectionChange(emptySet())
                }
            }
            Spacer(Modifier.height(9.dp))
            ChampTexte(
                value = channelQuery,
                onValueChange = { channelQuery = it },
                placeholder = "Rechercher une chaîne"
            )
            Spacer(Modifier.height(10.dp))
            LazyVerticalGrid(
                columns = GridCells.Fixed(4),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(
                        (((LocalConfiguration.current.screenWidthDp - 53).coerceAtLeast(0) * 0.75f) + 14f)
                            .coerceAtLeast(230f).dp
                    ),
                horizontalArrangement = Arrangement.spacedBy(7.dp),
                verticalArrangement = Arrangement.spacedBy(7.dp),
                userScrollEnabled = true
            ) {
                items(availableChannels) { channel ->
                    CarreauChaine(
                        channel = channel,
                        index = CATALOGUE.indexOf(channel).coerceAtLeast(0),
                        selected = channel in selectedChannels,
                        onClick = {
                            onSelectionChange(
                                if (channel in selectedChannels) selectedChannels - channel
                                else selectedChannels + channel
                            )
                        }
                    )
                }
            }
            Spacer(Modifier.height(18.dp))
        }
        SystemNavBar()
    }
}

@Composable
private fun CarreauChaine(
    channel: String,
    index: Int,
    selected: Boolean,
    onClick: () -> Unit
) {
    val transition = rememberInfiniteTransition(label = "channel-preview")
    val animation by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 2200 + (index % 4) * 250, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "preview-position"
    )
    val hue = ((index * 47) % 360).toFloat()
    val colorA = Color.hsv(hue, 0.72f, 0.7f)
    val colorB = Color.hsv((hue + 105f) % 360f, 0.78f, 0.35f)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .aspectRatio(1f)
            .clip(RoundedCornerShape(12.dp))
            .background(SnotColors.surface)
            .border(
                1.dp,
                if (selected) SnotColors.accent else SnotColors.border,
                RoundedCornerShape(12.dp)
            )
            .clickable(onClick = onClick)
            .padding(5.dp)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .clip(RoundedCornerShape(9.dp))
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.linearGradient(
                            colors = listOf(colorA, colorB, colorA),
                            start = Offset(animation * 260f, 0f),
                            end = Offset(260f - animation * 130f, 240f)
                        )
                    )
            )
            Text(
                "▶",
                color = Color.White.copy(alpha = 0.94f),
                fontSize = 17.sp,
                modifier = Modifier.align(Alignment.Center)
            )
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(3.dp)
                    .size(17.dp)
                    .clip(CircleShape)
                    .background(if (selected) SnotColors.accent else Color(0x990A0A0C))
                    .border(
                        1.dp,
                        if (selected) SnotColors.accent else SnotColors.secondary,
                        CircleShape
                    ),
                contentAlignment = Alignment.Center
            ) {
                if (selected) {
                    Text("✓", color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
        Text(
            channel,
            color = Color.White,
            fontSize = 9.5.sp,
            lineHeight = 11.sp,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier
                .fillMaxWidth()
                .height(24.dp)
                .padding(top = 3.dp)
        )
    }
}

@Composable
private fun Header(onLogout: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(46.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(SnotColors.accent),
            contentAlignment = Alignment.Center
        ) {
            Text("▶", color = Color.White, fontSize = 19.sp)
        }
        Spacer(Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text("SNOT", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Text(
                "ADMINISTRATEUR",
                color = SnotColors.gold,
                fontSize = 9.5.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.1.sp
            )
        }
        SmallOutlineButton("Déconnexion", SnotColors.secondary, onClick = onLogout)
    }
}

@Composable
private fun NavTabs(activeTab: String, onTabSelected: (String) -> Unit) {
    val tabs = listOf("Accueil", "Playlists", "Mes programmes", "Clients")
    Column {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            tabs.forEach { tab ->
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .clickable { onTabSelected(tab) }
                        .padding(horizontal = 7.dp, vertical = 8.dp)
                ) {
                    Text(
                        tab,
                        color = if (tab == activeTab) Color.White else SnotColors.secondary,
                        fontSize = 12.sp,
                        fontWeight = if (tab == activeTab) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1
                    )
                }
            }
        }
        Box(
            modifier = Modifier
                .padding(top = 4.dp)
                .width(230.dp)
                .height(5.dp)
                .clip(RoundedCornerShape(50))
                .background(SnotColors.navIndicator)
        )
    }
}

@Composable
private fun ChampTexte(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(SnotColors.field)
            .border(1.dp, SnotColors.border, RoundedCornerShape(12.dp))
            .padding(horizontal = 13.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box {
            if (value.isEmpty()) {
                Text(placeholder, color = SnotColors.secondary, fontSize = 13.sp)
            }
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                singleLine = true,
                textStyle = TextStyle(color = Color.White, fontSize = 13.sp),
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}

@Composable
private fun SmallPrimaryButton(label: String, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 14.dp, vertical = 8.dp),
        shape = RoundedCornerShape(10.dp),
        colors = ButtonDefaults.buttonColors(containerColor = SnotColors.accent, contentColor = Color.White)
    ) {
        Text(label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun SmallOutlineButton(
    label: String,
    color: Color,
    enabled: Boolean = true,
    onClick: () -> Unit
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 9.dp, vertical = 5.dp),
        shape = RoundedCornerShape(10.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, color),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = color)
    ) {
        Text(label, fontSize = 11.sp, maxLines = 1)
    }
}

@Composable
private fun SystemNavBar() {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(35.dp)
            .background(SnotColors.background),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Canvas(modifier = Modifier.size(14.dp)) {
            drawRect(
                color = SnotColors.systemNav,
                topLeft = Offset(size.width * 0.15f, size.height * 0.15f),
                size = Size(size.width * 0.7f, size.height * 0.7f),
                style = Stroke(width = 1.5.dp.toPx())
            )
        }
        Spacer(Modifier.width(40.dp))
        Canvas(modifier = Modifier.size(14.dp)) {
            drawCircle(
                color = SnotColors.systemNav,
                radius = size.minDimension * 0.36f,
                style = Stroke(width = 1.5.dp.toPx())
            )
        }
        Spacer(Modifier.width(40.dp))
        Canvas(modifier = Modifier.size(14.dp)) {
            val path = Path().apply {
                moveTo(size.width / 2f, size.height * 0.15f)
                lineTo(size.width * 0.85f, size.height * 0.82f)
                lineTo(size.width * 0.15f, size.height * 0.82f)
                close()
            }
            drawPath(path, color = SnotColors.systemNav, style = Stroke(width = 1.5.dp.toPx()))
        }
    }
}
