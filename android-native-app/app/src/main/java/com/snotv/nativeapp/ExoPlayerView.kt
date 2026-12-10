package com.snotv.nativeapp

import android.content.Context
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
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.hls.HlsMediaSource
import androidx.media3.ui.PlayerView

@androidx.annotation.OptIn(UnstableApi::class)
@Composable
fun ExoPlayerView(
    streamUrl: String,
    title: String,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    // Intercepter le bouton RETOUR pour quitter le lecteur vidéo
    BackHandler {
        onBack()
    }

    val exoPlayer = remember(context, streamUrl) {
        ExoPlayer.Builder(context).build().apply {
            val dataSourceFactory = DefaultHttpDataSource.Factory()
                .setUserAgent("CanalPlusSport/5.12.0 (Android TV; SDK 30; Build/RP1A.200720.011)")

            val mediaItem = MediaItem.fromUri(Uri.parse(streamUrl))
            val mediaSource = if (streamUrl.contains(".m3u8")) {
                HlsMediaSource.Factory(dataSourceFactory).createMediaSource(mediaItem)
            } else {
                // Flux direct ou MPEG-TS (.ts)
                HlsMediaSource.Factory(dataSourceFactory).createMediaSource(mediaItem)
            }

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
                    isLoading = false
                    errorMessage = "Erreur de lecture du flux (${error.errorCodeName}). Réessayez ultérieurement."
                }
            })
        }
    }

    DisposableEffect(Unit) {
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
