package com.snotv.nativeapp

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.LoadControl
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.ui.PlayerView

@androidx.annotation.OptIn(UnstableApi::class)
@Composable
fun ExoPlayerView(
    streamUrl: String,
    title: String,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    var isLoading by remember(streamUrl) { mutableStateOf(true) }
    var errorMessage by remember(streamUrl) { mutableStateOf<String?>(null) }
    // Le relais /api/stream n'a pas d'extension : on essaie HLS, puis flux direct.
    val isRelay = streamUrl.contains("/api/stream?")
    var asProgressive by remember(streamUrl) { mutableStateOf(false) }

    // Intercepter le bouton RETOUR pour quitter le lecteur vidéo
    BackHandler {
        onBack()
    }

    LaunchedEffect(streamUrl) {
        if (streamUrl.contains("youtube.com") || streamUrl.contains("youtu.be")) {
            for (pkg in arrayOf("com.google.android.youtube.tv", "com.google.android.youtube")) {
                try {
                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(streamUrl)).apply {
                        setPackage(pkg)
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    context.startActivity(intent)
                    return@LaunchedEffect
                } catch (_: Exception) {}
            }
            try {
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(streamUrl)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            } catch (_: Exception) {}
        }
    }

    val exoPlayer = remember(context, streamUrl, asProgressive) {
        val loadControl: LoadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(
                15_000,   // démarrer sans attendre plusieurs minutes
                120_000,  // plafond de tampon cible : jusqu'à 2 minutes
                2_500,
                5_000
            )
            .setPrioritizeTimeOverSizeThresholds(true)
            .build()
        ExoPlayer.Builder(context).setLoadControl(loadControl).build().apply {
            val dataSourceFactory = OkHttpDataSource.Factory(ProxyManager.buildOkHttpClient())
                .setUserAgent(Config.DESKTOP_UA)

            val mediaItem = MediaItem.Builder()
                .setUri(Uri.parse(streamUrl))
                .setMimeType(if (isRelay && !asProgressive) MimeTypes.APPLICATION_M3U8 else null)
                .build()
            val mediaSource = DefaultMediaSourceFactory(context)
                .setDataSourceFactory(dataSourceFactory)
                .createMediaSource(mediaItem)
            setMediaSource(mediaSource)
            prepare()
            playWhenReady = true

            addListener(object : Player.Listener {
                override fun onPlaybackStateChanged(playbackState: Int) {
                    if (playbackState == Player.STATE_READY) {
                        isLoading = false
                    } else if (playbackState == Player.STATE_BUFFERING) {
                        isLoading = true
                    }
                }

                override fun onPlayerError(error: PlaybackException) {
                    val notHls = error.errorCode == PlaybackException.ERROR_CODE_PARSING_MANIFEST_MALFORMED ||
                        error.errorCode == PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED
                    if (isRelay && !asProgressive && notHls) {
                        asProgressive = true
                        return
                    }
                    isLoading = false
                    errorMessage = "Erreur de lecture du flux (${error.errorCodeName}). Réessayez ultérieurement."
                }
            })
        }
    }

    DisposableEffect(exoPlayer) {
        onDispose {
            exoPlayer.release()
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
    ) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    player = exoPlayer
                    useController = true
                    keepScreenOn = true // ÉCRAN TOUJOURS ALLUMÉ PENDANT LA LECTURE
                    layoutParams = FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                }
            },
            // Au zapping, rattacher le nouveau lecteur à la vue existante.
            update = { view -> view.player = exoPlayer },
            modifier = Modifier.fillMaxSize()
        )

        // Titre de la chaîne en haut
        Text(
            text = title,
            color = Color.White,
            fontSize = 18.sp,
            modifier = Modifier
                .align(Alignment.TopStart)
                .padding(24.dp)
                .background(Color.Black.copy(alpha = 0.6f))
                .padding(horizontal = 12.dp, vertical = 6.dp)
        )

        // Indicateur de chargement
        if (isLoading && errorMessage == null) {
            CircularProgressIndicator(
                color = Color(0xFFE11D48),
                modifier = Modifier.align(Alignment.Center)
            )
        }

        // Message d'erreur clair si le flux est indisponible
        errorMessage?.let { msg ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.9f)),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = "⚠️ $msg",
                    color = Color.Red,
                    fontSize = 16.sp,
                    modifier = Modifier.padding(24.dp)
                )
            }
        }
    }
}
