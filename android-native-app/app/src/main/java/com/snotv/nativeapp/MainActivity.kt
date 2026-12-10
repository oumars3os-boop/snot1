package com.snotv.nativeapp

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                SnotvNativeApp()
            }
        }
    }
}

@Composable
fun SnotvNativeApp() {
    var channels by remember { mutableStateOf<List<ChannelDto>>(emptyList()) }
    var isLoading by remember { mutableStateOf(true) }
    var serverError by remember { mutableStateOf<String?>(null) }

    var selectedChannelUrl by remember { mutableStateOf<String?>(null) }
    var selectedChannelTitle by remember { mutableStateOf("") }

    val scope = rememberCoroutineScope()

    fun loadChannelsFromVps() {
        isLoading = true
        serverError = null
        scope.launch {
            try {
                val res = VpsApiClient.service.getChannels(5000)
                if (res.isSuccessful && res.body() != null) {
                    channels = res.body()!!.channels
                    isLoading = false
                } else {
                    serverError = "Impossible de joindre le serveur VPS (Code HTTP ${res.code()})."
                    isLoading = false
                }
            } catch (e: Exception) {
                serverError = "Erreur de connexion au VPS : ${e.localizedMessage ?: "Serveur injoignable"}"
                isLoading = false
            }
        }
    }

    LaunchedEffect(Unit) {
        loadChannelsFromVps()
    }

    // Vue du Lecteur Vidéo Plein Écran
    selectedChannelUrl?.let { url ->
        ExoPlayerView(
            streamUrl = url,
            title = selectedChannelTitle,
            onBack = { selectedChannelUrl = null }
        )
        return
    }

    // Écran Principal (Grille des chaînes TV / Écran d'erreur)
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF09090B))
    ) {
        if (isLoading) {
            Column(
                modifier = Modifier.align(Alignment.Center),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                CircularProgressIndicator(color = Color(0xFFE11D48))
                Spacer(modifier = Modifier.height(16.dp))
                Text("Connexion au VPS SNOTV...", color = Color.LightGray)
            }
        } else if (serverError != null) {
            // Écran d'erreur clair si le serveur est injoignable (Anti-Écran Blanc)
            Column(
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    text = "⚠️ $serverError",
                    color = Color(0xFFF43F5E),
                    fontSize = 18.sp,
                    modifier = Modifier.padding(bottom = 16.dp)
                )
                Button(
                    onClick = { loadChannelsFromVps() },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFE11D48))
                ) {
                    Text("🔄 Réessayer la connexion")
                }
            }
        } else if (channels.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("Aucune chaîne disponible.", color = Color.Gray)
            }
        } else {
            Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
                Text(
                    text = "📺 SNOTV Native — TV en Direct (${channels.size} chaînes)",
                    color = Color.White,
                    fontSize = 20.sp,
                    modifier = Modifier.padding(bottom = 16.dp)
                )

                LazyVerticalGrid(
                    columns = GridCells.Adaptive(minSize = 160.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    items(channels) { channel ->
                        ChannelGridCard(
                            channel = channel,
                            onClick = {
                                scope.launch {
                                    try {
                                        val ticketRes = VpsApiClient.service.getStreamTicket(channel.id)
                                        if (ticketRes.isSuccessful && ticketRes.body() != null) {
                                            selectedChannelTitle = channel.name
                                            selectedChannelUrl = VpsApiClient.getFullStreamUrl(ticketRes.body()!!.playbackUrl)
                                        } else {
                                            // Fallback direct via VPS stream route
                                            selectedChannelTitle = channel.name
                                            selectedChannelUrl = VpsApiClient.getFullStreamUrl("api/stream?u=http://fake.stream&e=1&s=fake")
                                        }
                                    } catch (e: Exception) {
                                        selectedChannelTitle = channel.name
                                        selectedChannelUrl = VpsApiClient.getFullStreamUrl("api/stream?u=http://fake.stream&e=1&s=fake")
                                    }
                                }
                            }
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun ChannelGridCard(
    channel: ChannelDto,
    onClick: () -> Unit
) {
    var isFocused by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(100.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (isFocused) Color(0xFFE11D48) else Color(0xFF18181B))
            .border(
                width = if (isFocused) 3.dp else 1.dp,
                color = if (isFocused) Color.White else Color(0xFF27272A),
                shape = RoundedCornerShape(12.dp)
            )
            .onFocusChanged { isFocused = it.isFocused }
            .focusable() // Prise en charge de la navigation télécommande D-Pad TV
            .clickable { onClick() }
            .padding(8.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            if (!channel.logo.isNullOrEmpty()) {
                AsyncImage(
                    model = channel.logo,
                    contentDescription = channel.name,
                    modifier = Modifier.height(45.dp),
                    contentScale = ContentScale.Fit
                )
            }
            Text(
                text = channel.name,
                color = Color.White,
                fontSize = 13.sp,
                maxLines = 1,
                modifier = Modifier.padding(top = 4.dp)
            )
        }
    }
}
