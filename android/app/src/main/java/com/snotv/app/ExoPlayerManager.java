package com.snotv.app;

import android.app.Activity;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.util.LruCache;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.exoplayer.hls.HlsMediaSource;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.database.StandaloneDatabaseProvider;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.cache.CacheDataSource;
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor;
import androidx.media3.datasource.cache.SimpleCache;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

@OptIn(markerClass = UnstableApi.class)
public class ExoPlayerManager {
    private static final String TAG_NET = "SnotNetwork";
    private static final String TAG_BUF = "SnotBuffer";
    private static final String TAG_VID = "SnotVideo";

    public interface ChannelSelectionListener {
        void onChannelSelected(String channelId);
    }

    public interface PlaybackErrorListener {
        void onPlaybackError(String sessionId, String message);
    }

    private static final class Channel {
        final String id;
        final String name;
        final String group;
        final String logo;

        Channel(String id, String name, String group, String logo) {
            this.id = id;
            this.name = name;
            this.group = group;
            this.logo = logo;
        }

        @Override
        public String toString() {
            return name;
        }
    }

    private static final class ChannelRowHolder {
        final LinearLayout row;
        final TextView number;
        final TextView placeholder;
        final ImageView logo;
        final TextView name;
        final TextView group;

        ChannelRowHolder(
            LinearLayout row,
            TextView number,
            TextView placeholder,
            ImageView logo,
            TextView name,
            TextView group
        ) {
            this.row = row;
            this.number = number;
            this.placeholder = placeholder;
            this.logo = logo;
            this.name = name;
            this.group = group;
        }
    }

    private final Activity activity;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final List<Channel> channels = new ArrayList<>();
    private final Set<Integer> consumedDpadKeys = new HashSet<>();
    private final ExecutorService logoExecutor = Executors.newFixedThreadPool(2);
    private final LruCache<String, Bitmap> logoCache = new LruCache<String, Bitmap>(4 * 1024 * 1024) {
        @Override
        protected int sizeOf(String key, Bitmap bitmap) {
            return bitmap.getByteCount();
        }
    };

    private ExoPlayer exoPlayer;
    private PlayerView playerView;
    private FrameLayout overlay;
    private FrameLayout drawer;
    private ListView channelList;
    private ChannelAdapter channelAdapter;
    private TextView statusOverlay;
    private View webView;
    private Runnable onClose;
    private ChannelSelectionListener channelSelectionListener;
    private PlaybackErrorListener playbackErrorListener;
    private String activeSessionId;
    private String activeUrl;
    private String progressiveUrl; // lien relayé qui s'est révélé ne pas être du HLS
    private Map<String, String> activeHeaders = new HashMap<>();
    private String currentChannelId;
    private int selectedChannelIndex;
    private TextView drawerHeading;
    private boolean drawerDismissed; // fermé volontairement avec Retour
    private String playbackStatus = "";
    private String numberBuffer = "";
    private int playbackGeneration;
    private int playbackAttempt;
    private boolean playbackFailureReported;
    private boolean networkAvailable = true;
    private boolean hasVideoOutput;
    private boolean networkStallDetected;
    private long lastPlaybackPositionMs = -1;
    private long lastPlaybackProgressAt;
    private Runnable numberInputCommit;
    private Runnable overlayTimeout;
    private Runnable playbackHealthCheck;
    private Runnable networkLossTimeout;

    // --- Système de Réservoir de Cache Disque & Mémoire (SimpleCache) ---
    private static SimpleCache downloadReservoirCache;

    private static synchronized SimpleCache getReservoirCache(Context context) {
        if (downloadReservoirCache == null) {
            File cacheDir = new File(context.getApplicationContext().getCacheDir(), "snot_video_reservoir");
            LeastRecentlyUsedCacheEvictor evictor = new LeastRecentlyUsedCacheEvictor(250 * 1024 * 1024); // 250 Mo de réservoir permanent
            StandaloneDatabaseProvider databaseProvider = new StandaloneDatabaseProvider(context);
            downloadReservoirCache = new SimpleCache(cacheDir, evictor, databaseProvider);
            Log.d(TAG_BUF, "[SnotBuffer] Réservoir de cache vidéo initialisé à " + cacheDir.getAbsolutePath());
        }
        return downloadReservoirCache;
    }

    public ExoPlayerManager(Context context) {
        activity = (Activity) context;
        createExoPlayer(0);
    }

    private void createExoPlayer(int generation) {
        if (exoPlayer != null) {
            try {
                exoPlayer.release();
            } catch (Exception ignored) {}
        }

        // Configuration LoadControl Turbo Vitesse max (jusqu'à 120s d'avance, démarrage instantané en 1.5s)
        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(
                30000,   // réserve visée
                120000,  // réserve maximale
                4000,    // avant d'afficher l'image
                8000     // après un blocage : on reprend avec assez d'avance
            )
            .setTargetBufferBytes(100 * 1024 * 1024) // 100 Mo de buffer cible pour vitesse maximale
            .build();

        DefaultHttpDataSource.Factory httpDataSourceFactory = new DefaultHttpDataSource.Factory()
            .setConnectTimeoutMs(8000)
            .setReadTimeoutMs(12000)
            .setUserAgent("SNOT-TV/1.0 ExoPlayer Turbo");

        // Réservoir de cache intelligent : stocke les segments téléchargés et permet la lecture hors-ligne / sur coupure
        CacheDataSource.Factory cacheDataSourceFactory = new CacheDataSource.Factory()
            .setCache(getReservoirCache(activity))
            .setUpstreamDataSourceFactory(httpDataSourceFactory)
            .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR);

        exoPlayer = new ExoPlayer.Builder(activity)
            .setLoadControl(loadControl)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(cacheDataSourceFactory))
            .build();

        exoPlayer.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (generation != playbackGeneration) return;
                activity.runOnUiThread(() -> handlePlaybackState(playbackState));
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                Log.e(TAG_VID, "[SnotVideo] Erreur ExoPlayer: " + error.getMessage(), error);
                if (generation != playbackGeneration) return;
                activity.runOnUiThread(() -> {
                    boolean notHls = error.errorCode == PlaybackException.ERROR_CODE_PARSING_MANIFEST_MALFORMED
                        || error.errorCode == PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED;
                    if (notHls && activeUrl != null && !activeUrl.equals(progressiveUrl)
                        && "/api/stream".equals(Uri.parse(activeUrl).getPath())) {
                        progressiveUrl = activeUrl;
                        startPlaybackAttempt(generation);
                        return;
                    }
                    handlePlaybackError(error);
                });
            }
        });
    }

    private void handlePlaybackState(int playbackState) {
        if (overlay == null || activeSessionId == null) return;

        if (playbackState == Player.STATE_BUFFERING) {
            hasVideoOutput = false;
            Log.d(TAG_BUF, "[SnotBuffer] Remplissage du réservoir & préchargement en cours...");
        } else if (playbackState == Player.STATE_READY) {
            hasVideoOutput = true;
            playbackAttempt = 0;
            playbackFailureReported = false;
            Log.d(TAG_VID, "[SnotVideo] Lecture fluide prête depuis le réservoir (STATE_READY).");
        } else if (playbackState == Player.STATE_ENDED) {
            Log.w(TAG_VID, "[SnotVideo] Flux terminé (STATE_ENDED).");
            retryOrReportPlaybackFailure(playbackGeneration);
        }
    }

    private void handlePlaybackError(PlaybackException error) {
        int errorCode = error.errorCode;
        Log.e(TAG_NET, "[SnotNetwork] Erreur réseau/flux ExoPlayer code: " + errorCode);
        if (errorCode == PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS
            || errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED
            || errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT) {
            retryOrReportPlaybackFailure(playbackGeneration);
        } else {
            reportPlaybackFailure();
        }
    }

    public void play(
        String url,
        String sessionId,
        Map<String, String> headers,
        Runnable closeListener,
        ChannelSelectionListener selectionListener,
        PlaybackErrorListener errorListener
    ) {
        if (!url.startsWith("https://") && !url.startsWith("http://")) {
            throw new IllegalArgumentException("ExoPlayer accepte uniquement une URL HTTP ou HTTPS.");
        }

        boolean replacingPlayback = overlay != null;
        cancelPlaybackTasks();
        if (replacingPlayback) {
            playbackGeneration++;
            if (statusOverlay != null) statusOverlay.setVisibility(View.GONE);
            stopExoPlayer();
        } else {
            String nextPlaybackStatus = playbackStatus;
            stop(false);
            playbackStatus = nextPlaybackStatus;
        }

        if (statusOverlay != null) statusOverlay.setVisibility(View.GONE);
        playbackAttempt = 0;
        playbackFailureReported = false;
        hasVideoOutput = false;
        networkStallDetected = false;
        createExoPlayer(playbackGeneration);

        onClose = closeListener;
        channelSelectionListener = selectionListener;
        playbackErrorListener = errorListener;
        activeSessionId = sessionId;
        activeUrl = url;
        activeHeaders = headers == null ? new HashMap<>() : new HashMap<>(headers);

        if (!replacingPlayback) {
            FrameLayout root = activity.findViewById(android.R.id.content);
            overlay = new FrameLayout(activity);
            overlay.setBackgroundColor(Color.BLACK);
            overlay.setFocusable(true);
            overlay.setFocusableInTouchMode(true);
            overlay.setElevation(1000f * activity.getResources().getDisplayMetrics().density);

            playerView = new PlayerView(activity);
            playerView.setUseController(false);
            playerView.setShutterBackgroundColor(Color.BLACK);
            overlay.addView(playerView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            ));

            statusOverlay = new TextView(activity);
            statusOverlay.setTextColor(Color.WHITE);
            statusOverlay.setTextSize(18f);
            statusOverlay.setPadding(dp(18), dp(12), dp(18), dp(12));
            statusOverlay.setBackgroundColor(0xDD111111);
            statusOverlay.setVisibility(View.GONE);
            FrameLayout.LayoutParams statusParams = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP | Gravity.START
            );
            int margin = dp(28);
            statusParams.setMargins(margin, margin, margin, margin);
            overlay.addView(statusOverlay, statusParams);

            root.addView(overlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            ));
            overlay.bringToFront();

            if (activity instanceof MainActivity) {
                MainActivity mainActivity = (MainActivity) activity;
                if (mainActivity.getBridge() != null && mainActivity.getBridge().getWebView() != null) {
                    webView = mainActivity.getBridge().getWebView();
                    webView.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
                    webView.setVisibility(View.INVISIBLE);
                }
            }
        }

        try {
            playerView.setPlayer(exoPlayer);
            if (networkAvailable) {
                startPlaybackAttempt(playbackGeneration);
            } else {
                scheduleNetworkLossTimeout(playbackGeneration);
            }
        } catch (RuntimeException error) {
            stop(false);
            throw error;
        }
        if (drawer == null) {
            overlay.requestFocus();
            if (!channels.isEmpty() && !drawerDismissed) openChannelDrawer();
        }
    }

    private void startPlaybackAttempt(int generation) {
        if (generation != playbackGeneration || exoPlayer == null || activeUrl == null) return;
        if (!networkAvailable) return;

        playbackAttempt++;
        hasVideoOutput = false;
        lastPlaybackPositionMs = -1;
        lastPlaybackProgressAt = SystemClock.elapsedRealtime();

        Log.d(TAG_NET, "[SnotNetwork] Connexion ExoPlayer au flux (via Réservoir): " + activeUrl);
        exoPlayer.setVolume(1.0f); // Son toujours ouvert / activé au max

        DefaultHttpDataSource.Factory httpDataSourceFactory = new DefaultHttpDataSource.Factory()
            .setConnectTimeoutMs(10000)
            .setReadTimeoutMs(15000)
            .setUserAgent("SNOT-TV/1.0 ExoPlayer")
            .setDefaultRequestProperties(activeHeaders);

        CacheDataSource.Factory cacheDataSourceFactory = new CacheDataSource.Factory()
            .setCache(getReservoirCache(activity))
            .setUpstreamDataSourceFactory(httpDataSourceFactory)
            .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR);

        // Le relais /api/stream n'a pas d'extension : on essaie HLS, puis flux direct.
        Uri uri = Uri.parse(activeUrl);
        String path = uri.getPath() == null ? "" : uri.getPath();
        boolean hls = path.endsWith(".m3u8")
            || (path.equals("/api/stream") && !activeUrl.equals(progressiveUrl));
        if (hls) {
            // Les playlists en direct changent : elles ne doivent jamais venir du cache.
            HlsMediaSource.Factory hlsFactory = new HlsMediaSource.Factory(dataType ->
                dataType == C.DATA_TYPE_MANIFEST
                    ? httpDataSourceFactory.createDataSource()
                    : cacheDataSourceFactory.createDataSource());
            exoPlayer.setMediaSource(hlsFactory.createMediaSource(MediaItem.fromUri(uri)));
        } else {
            // Sans cache : un direct relu depuis le cache rejoue l'ancien début puis se fige.
            exoPlayer.setMediaSource(
                new DefaultMediaSourceFactory(httpDataSourceFactory).createMediaSource(MediaItem.fromUri(uri)));
        }
        exoPlayer.prepare();
        exoPlayer.play();

        schedulePlaybackHealthCheck(generation);
    }

    private void retryOrReportPlaybackFailure(int generation) {
        if (generation != playbackGeneration || overlay == null || activeSessionId == null) {
            return;
        }
        if (playbackAttempt >= 2) {
            reportPlaybackFailure();
            return;
        }
        long delay = playbackAttempt == 1 ? 500 : 1000;
        mainHandler.postDelayed(() -> {
            if (generation == playbackGeneration && overlay != null && exoPlayer != null) {
                Log.w(TAG_NET, "[SnotNetwork] Tentative de lecture depuis le réservoir (" + playbackAttempt + "/3)...");
                // Un film reprend où il était ; seul un direct revient au présent.
                if (exoPlayer.isCurrentMediaItemLive()) exoPlayer.seekToDefaultPosition();
                playbackAttempt++;
                exoPlayer.prepare();
                exoPlayer.play();
            }
        }, delay);
    }

    private void schedulePlaybackHealthCheck(int generation) {
        cancelPlaybackHealthCheck();
        playbackHealthCheck = () -> {
            playbackHealthCheck = null;
            if (generation != playbackGeneration || overlay == null || activeSessionId == null || exoPlayer == null) {
                return;
            }
            long now = SystemClock.elapsedRealtime();
            long currentPos = exoPlayer.getCurrentPosition();
            if (currentPos >= 0 && currentPos != lastPlaybackPositionMs) {
                lastPlaybackPositionMs = currentPos;
                lastPlaybackProgressAt = now;
                playbackAttempt = 0;
                playbackFailureReported = false;
            } else if (now - lastPlaybackProgressAt >= 10000 && exoPlayer.getPlayWhenReady()) {
                lastPlaybackProgressAt = now; // laisser le temps à la nouvelle tentative
                // Grâce au réservoir, on tolère jusqu'à 15-30s sans connexion avant d'alerter
                retryOrReportPlaybackFailure(generation);
            }
            if (overlay != null && generation == playbackGeneration) {
                schedulePlaybackHealthCheck(generation);
            }
        };
        mainHandler.postDelayed(playbackHealthCheck, 2000);
    }

    private void cancelPlaybackHealthCheck() {
        if (playbackHealthCheck != null) {
            mainHandler.removeCallbacks(playbackHealthCheck);
            playbackHealthCheck = null;
        }
    }

    private void scheduleNetworkLossTimeout(int generation) {
        cancelNetworkLossTimeout();
        networkLossTimeout = () -> {
            networkLossTimeout = null;
            if (generation != playbackGeneration || overlay == null || activeSessionId == null) return;
            // Avec le réservoir, on maintient la lecture jusqu'à 60 secondes en cas de coupure de connexion
            if (!hasVideoOutput || networkStallDetected) {
                reportPlaybackFailure();
            }
        };
        mainHandler.postDelayed(networkLossTimeout, 60000); // 60 secondes de tolérance grâce au réservoir
    }

    private void cancelNetworkLossTimeout() {
        if (networkLossTimeout != null) {
            mainHandler.removeCallbacks(networkLossTimeout);
            networkLossTimeout = null;
        }
    }

    public void onNetworkAvailabilityChanged(boolean available) {
        networkAvailable = available;
        if (overlay != null && activeSessionId != null) {
            activity.runOnUiThread(() -> {
                if (available) {
                    Log.d(TAG_NET, "[SnotNetwork] Réseau rétabli — remplissage du réservoir relancé.");
                    if (playbackFailureReported) {
                        boostPlayback();
                    } else if (exoPlayer != null && !exoPlayer.isPlaying()) {
                        exoPlayer.play();
                    }
                } else {
                    Log.w(TAG_NET, "[SnotNetwork] Réseau coupé — lecture maintenue depuis le réservoir (jusqu'à 1 minute)...");
                    scheduleNetworkLossTimeout(playbackGeneration);
                }
            });
        }
    }

    private void stopExoPlayer() {
        if (exoPlayer != null) {
            try {
                exoPlayer.stop();
                exoPlayer.clearMediaItems();
            } catch (Exception ignored) {}
        }
    }

    private void cancelPlaybackTasks() {
        cancelPlaybackHealthCheck();
        cancelNetworkLossTimeout();
    }

    // Ne ferme jamais le plein écran : on affiche l'erreur et la liste reste utilisable.
    private void reportPlaybackFailure() {
        if (playbackFailureReported || activeSessionId == null || statusOverlay == null) return;
        playbackFailureReported = true;
        if (overlayTimeout != null) mainHandler.removeCallbacks(overlayTimeout);
        PlaybackException error = exoPlayer == null ? null : exoPlayer.getPlayerError();
        String reason = !networkAvailable ? "réseau coupé"
            : error != null ? error.getErrorCodeName() : "le flux ne répond pas";
        statusOverlay.setText("Chaîne indisponible (" + reason + "). Choisissez-en une autre.");
        statusOverlay.setVisibility(View.VISIBLE);
        statusOverlay.bringToFront();
        // Le site cherche alors une autre version de la chaîne.
        if (playbackErrorListener != null) playbackErrorListener.onPlaybackError(activeSessionId, reason);
        drawerDismissed = false;
        if (!channels.isEmpty()) openChannelDrawer();
    }

    public void stop() {
        stop(true);
    }

    public void stop(boolean notifyClose) {
        cancelPlaybackTasks();
        playbackGeneration++;
        activeSessionId = null;
        activeUrl = null;
        if (notifyClose) drawerDismissed = false;
        hasVideoOutput = false;
        networkStallDetected = false;

        stopExoPlayer();
        if (exoPlayer != null) {
            try {
                exoPlayer.release();
                exoPlayer = null;
            } catch (Exception ignored) {}
        }

        closeChannelDrawer();
        if (overlay != null) {
            FrameLayout root = activity.findViewById(android.R.id.content);
            root.removeView(overlay);
            overlay = null;
            playerView = null;
            statusOverlay = null;
        }

        if (webView != null) {
            webView.setVisibility(View.VISIBLE);
            webView.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            webView.requestFocus();
            webView = null;
        }

        if (notifyClose && onClose != null) {
            Runnable r = onClose;
            onClose = null;
            r.run();
        }
    }

    public void stop(String sessionId) {
        if (sessionId == null || sessionId.equals(activeSessionId)) {
            stop(true);
        }
    }

    public boolean isShowing() {
        return overlay != null;
    }

    public boolean handleBack() {
        if (drawer != null) {
            drawerDismissed = true;
            closeChannelDrawer();
            return true;
        }
        if (overlay != null) {
            stop();
            return true;
        }
        return false;
    }

    public void setChannels(JSONArray jsonChannels, ChannelSelectionListener selectionListener) {
        channels.clear();
        try {
            for (int i = 0; i < jsonChannels.length(); i++) {
                JSONObject obj = jsonChannels.getJSONObject(i);
                channels.add(new Channel(
                    obj.optString("id", String.valueOf(i)),
                    obj.optString("name", "Chaîne " + (i + 1)),
                    obj.optString("group", null),
                    obj.optString("logo", null)
                ));
            }
        } catch (JSONException ignored) {}
        // updateVlcChannels passe null : garder l'écouteur posé par play().
        if (selectionListener != null) channelSelectionListener = selectionListener;
        updateSelectedIndex();
        if (channels.isEmpty()) {
            closeChannelDrawer();
        } else if (drawer != null) {
            drawerHeading.setText("Sélection des chaînes (" + channels.size() + ")");
            channelList.setFocusable(true);
            channelAdapter.notifyDataSetChanged();
            positionSelectedChannel();
        } else if (overlay != null && !drawerDismissed) {
            openChannelDrawer();
        }
    }

    public void setCurrentChannel(String channelId) {
        currentChannelId = channelId;
        updateSelectedIndex();
        updateVisibleStatus();
    }

    public void setPlaybackStatus(String status) {
        playbackStatus = status == null ? "" : status;
    }

    public void onNetworkAvailabilityChangedNetwork(boolean available) {
        networkAvailable = available;
    }

    private void showTransientMessage(String message, long durationMs) {
        if (statusOverlay == null) return;
        statusOverlay.setText(message);
        statusOverlay.setVisibility(View.VISIBLE);
        statusOverlay.bringToFront();
        if (overlayTimeout != null) {
            mainHandler.removeCallbacks(overlayTimeout);
        }
        overlayTimeout = () -> {
            if (statusOverlay != null) {
                statusOverlay.setVisibility(View.GONE);
            }
        };
        mainHandler.postDelayed(overlayTimeout, durationMs);
    }

    private int dp(int v) {
        return Math.round(v * activity.getResources().getDisplayMetrics().density);
    }

    public boolean handleDpadKey(KeyEvent event) {
        int keyCode = event.getKeyCode();
        int action = event.getAction();
        if (action == KeyEvent.ACTION_UP && consumedDpadKeys.remove(keyCode)) {
            return true;
        }
        if (overlay == null || action != KeyEvent.ACTION_DOWN) {
            return false;
        }
        String digit = digitForKeyCode(keyCode);
        if (digit != null) {
            if (consumedDpadKeys.add(keyCode)) {
                appendChannelDigit(digit);
            }
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_CHANNEL_UP || keyCode == KeyEvent.KEYCODE_CHANNEL_DOWN) {
            consumedDpadKeys.add(keyCode);
            zapChannel(keyCode == KeyEvent.KEYCODE_CHANNEL_UP ? 1 : -1);
            return true;
        }
        if (drawer != null) {
            scheduleDrawerClose();
            if (keyCode == KeyEvent.KEYCODE_DPAD_UP || keyCode == KeyEvent.KEYCODE_DPAD_DOWN) {
                return false;
            }
            if (keyCode == KeyEvent.KEYCODE_DPAD_LEFT || keyCode == KeyEvent.KEYCODE_DPAD_RIGHT) {
                consumedDpadKeys.add(keyCode);
                zapChannel(keyCode == KeyEvent.KEYCODE_DPAD_RIGHT ? 1 : -1);
                return true;
            }
            if ((keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER)
                && channelList != null) {
                consumedDpadKeys.add(keyCode);
                android.view.View focused = activity.getCurrentFocus();
                int pos = channelList.getSelectedItemPosition();
                if (pos == ListView.INVALID_POSITION) pos = selectedChannelIndex;
                boolean onButton = focused instanceof android.widget.Button;
                drawerDismissed = true;
                if (onButton) focused.performClick();
                closeChannelDrawer();
                if (!onButton) selectChannel(pos);
                return true;
            }
            return false;
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_UP || keyCode == KeyEvent.KEYCODE_DPAD_DOWN) {
            consumedDpadKeys.add(keyCode);
            drawerDismissed = false;
            openChannelDrawer();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_LEFT || keyCode == KeyEvent.KEYCODE_DPAD_RIGHT) {
            consumedDpadKeys.add(keyCode);
            zapChannel(keyCode == KeyEvent.KEYCODE_DPAD_RIGHT ? 1 : -1);
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_CENTER
            || keyCode == KeyEvent.KEYCODE_ENTER
            || keyCode == KeyEvent.KEYCODE_INFO
            || keyCode == KeyEvent.KEYCODE_GUIDE) {
            // Désactivé en plein écran : aucun message ou action imposée à l'utilisateur sur OK
            return false;
        }
        return false;
    }

    public ExoPlayer getExoPlayer() {
        return exoPlayer;
    }

    private void appendChannelDigit(String digit) {
        numberBuffer += digit;
        showTransientMessage("Chaîne #" + numberBuffer, 2000);
        if (numberInputCommit != null) {
            mainHandler.removeCallbacks(numberInputCommit);
        }
        numberInputCommit = () -> {
            numberInputCommit = null;
            commitChannelNumber();
        };
        mainHandler.postDelayed(numberInputCommit, 1500);
    }

    private void commitChannelNumber() {
        if (numberBuffer.isEmpty()) return;
        try {
            int targetNum = Integer.parseInt(numberBuffer);
            numberBuffer = "";
            int targetIdx = targetNum - 1;
            if (targetIdx >= 0 && targetIdx < channels.size()) {
                selectChannel(targetIdx);
            } else {
                showTransientMessage("Chaîne #" + targetNum + " introuvable", 2000);
            }
        } catch (NumberFormatException e) {
            numberBuffer = "";
        }
    }

    private String digitForKeyCode(int keyCode) {
        if (keyCode >= KeyEvent.KEYCODE_0 && keyCode <= KeyEvent.KEYCODE_9) {
            return String.valueOf(keyCode - KeyEvent.KEYCODE_0);
        }
        if (keyCode >= KeyEvent.KEYCODE_NUMPAD_0 && keyCode <= KeyEvent.KEYCODE_NUMPAD_9) {
            return String.valueOf(keyCode - KeyEvent.KEYCODE_NUMPAD_0);
        }
        return null;
    }

    public boolean boostPlayback() {
        if (overlay == null || activeUrl == null) return false;
        // Même génération : sinon les événements du lecteur seraient ignorés.
        cancelPlaybackTasks();
        playbackAttempt = 0;
        playbackFailureReported = false;
        if (statusOverlay != null) statusOverlay.setVisibility(View.GONE);
        startPlaybackAttempt(playbackGeneration);
        return true;
    }

    // La liste se ferme seule 3 secondes après le dernier appui.
    private final Runnable drawerTimeout = () -> {
        drawerDismissed = true;
        closeChannelDrawer();
    };

    private void scheduleDrawerClose() {
        mainHandler.removeCallbacks(drawerTimeout);
        mainHandler.postDelayed(drawerTimeout, 3000);
    }

    private void openChannelDrawer() {
        if (overlay == null || drawer != null) return;
        updateSelectedIndex();
        drawer = new FrameLayout(activity);
        drawer.setBackgroundColor(0xD9000000);
        drawer.setElevation(1100f * activity.getResources().getDisplayMetrics().density);

        LinearLayout content = new LinearLayout(activity);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(16), dp(16), dp(16), dp(16));

        TextView heading = new TextView(activity);
        drawerHeading = heading;
        heading.setText("Sélection des chaînes (" + channels.size() + ")");
        heading.setTextColor(Color.WHITE);
        heading.setTextSize(18f);
        heading.setPadding(dp(8), dp(4), dp(8), dp(12));
        content.addView(heading, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        Button previousButton = new Button(activity);
        previousButton.setText("▲ Chaîne précédente");
        previousButton.setOnClickListener(view -> zapChannel(-1));
        content.addView(previousButton);

        channelList = new ListView(activity);
        channelList.setChoiceMode(ListView.CHOICE_MODE_SINGLE);
        channelList.setSelector(new ColorDrawable(0xFF8A7FFF)); // curseur visible
        channelList.setFocusable(true);
        channelList.setFocusableInTouchMode(true);
        channelAdapter = new ChannelAdapter();
        channelList.setAdapter(channelAdapter);
        channelList.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(android.widget.AdapterView<?> parent, View view, int position, long id) {
                selectedChannelIndex = position;
            }
            @Override
            public void onNothingSelected(android.widget.AdapterView<?> parent) {}
        });
        channelList.setOnItemClickListener((parent, view, position, id) -> {
            drawerDismissed = true;
            closeChannelDrawer();
            selectChannel(position);
        });
        content.addView(channelList, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0,
            1f
        ));

        Button nextButton = new Button(activity);
        nextButton.setText("▼ Chaîne suivante");
        nextButton.setOnClickListener(view -> zapChannel(1));
        content.addView(nextButton);

        Button boostButton = new Button(activity);
        boostButton.setText("Optimiser le lecteur");
        boostButton.setFocusable(true);
        boostButton.setOnClickListener(view -> boostPlayback());
        content.addView(boostButton, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        TextView hint = new TextView(activity);
        hint.setText("↑ ↓ Parcourir   OK Choisir   Retour Masquer");
        hint.setTextColor(0xFFB8B8C2);
        hint.setTextSize(11f);
        hint.setPadding(dp(8), dp(12), dp(8), dp(4));
        content.addView(hint);

        drawer.addView(content, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        int screenWidth = activity.getResources().getDisplayMetrics().widthPixels;
        int horizontalMargin = dp(16);
        int drawerWidth = Math.min(dp(360), (int) (screenWidth * 0.35f));
        drawerWidth = Math.min(drawerWidth, Math.max(0, screenWidth - horizontalMargin * 2));
        FrameLayout.LayoutParams drawerParams = new FrameLayout.LayoutParams(
            drawerWidth,
            FrameLayout.LayoutParams.MATCH_PARENT,
            Gravity.END
        );
        drawerParams.setMargins(horizontalMargin, dp(16), horizontalMargin, dp(16));
        overlay.addView(drawer, new FrameLayout.LayoutParams(drawerParams));
        drawer.bringToFront();
        scheduleDrawerClose();
        channelList.setOnTouchListener((view, event) -> {
            scheduleDrawerClose();
            return false;
        });

        if (channels.isEmpty()) {
            channelList.setFocusable(false);
            heading.setText("Aucune chaîne disponible");
            return;
        }
        positionSelectedChannel();
        channelList.requestFocus();
    }

    private void positionSelectedChannel() {
        if (channelList == null || channels.isEmpty()) return;
        channelList.post(() -> {
            if (channelList == null || channels.isEmpty()) return;
            int topMargin = Math.max(dp(16), (channelList.getHeight() - dp(64)) / 2);
            channelList.setSelectionFromTop(selectedChannelIndex, topMargin);
            if (!channelList.hasFocus()) {
                channelList.requestFocus();
            }
        });
    }

    private void closeChannelDrawer() {
        mainHandler.removeCallbacks(drawerTimeout);
        if (drawer == null) return;
        overlay.removeView(drawer);
        drawer = null;
        drawerHeading = null;
        if (channelList != null) {
            channelList.setAdapter(null);
            channelList = null;
        }
        if (overlay != null) {
            overlay.requestFocus();
        }
    }

    private void selectChannel(int position) {
        if (position < 0 || position >= channels.size()) return;
        Channel channel = channels.get(position);
        currentChannelId = channel.id;
        selectedChannelIndex = position;
        updateVisibleStatus();
        if (channelList != null) channelList.setSelection(position);
        if (channelSelectionListener != null) {
            channelSelectionListener.onChannelSelected(channel.id);
        }
    }

    private void zapChannel(int delta) {
        if (channels.isEmpty()) return;
        updateSelectedIndex();
        int next = (selectedChannelIndex + delta + channels.size()) % channels.size();
        selectChannel(next);
    }

    private void updateSelectedIndex() {
        for (int i = 0; i < channels.size(); i++) {
            if (channels.get(i).id.equals(currentChannelId)) {
                selectedChannelIndex = i;
                return;
            }
        }
    }

    private void updateVisibleStatus() {
        if (channelAdapter != null) {
            channelAdapter.notifyDataSetChanged();
        }
    }

    private class ChannelAdapter extends BaseAdapter {
        @Override
        public int getCount() { return channels.size(); }
        @Override
        public Channel getItem(int position) { return channels.get(position); }
        @Override
        public long getItemId(int position) { return position; }

        @Override
        public View getView(int position, View convertView, ViewGroup parent) {
            ChannelRowHolder holder;
            LinearLayout row;
            if (convertView == null) {
                row = new LinearLayout(activity);
                row.setOrientation(LinearLayout.HORIZONTAL);
                row.setGravity(Gravity.CENTER_VERTICAL);
                row.setPadding(dp(10), dp(8), dp(10), dp(8));

                TextView num = new TextView(activity);
                num.setTextColor(0xFF9A9AA3);
                num.setTextSize(13f);
                num.setLayoutParams(new LinearLayout.LayoutParams(dp(36), ViewGroup.LayoutParams.WRAP_CONTENT));
                row.addView(num);

                FrameLayout logoFrame = new FrameLayout(activity);
                int logoSize = dp(28);
                logoFrame.setLayoutParams(new LinearLayout.LayoutParams(logoSize, logoSize));

                TextView placeholder = new TextView(activity);
                placeholder.setTextColor(Color.WHITE);
                placeholder.setTextSize(10f);
                placeholder.setGravity(Gravity.CENTER);
                placeholder.setBackgroundColor(0xFF2C2C33);
                logoFrame.addView(placeholder, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

                ImageView iv = new ImageView(activity);
                iv.setScaleType(ImageView.ScaleType.FIT_CENTER);
                logoFrame.addView(iv, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                row.addView(logoFrame);

                LinearLayout textLayout = new LinearLayout(activity);
                textLayout.setOrientation(LinearLayout.VERTICAL);
                textLayout.setPadding(dp(10), 0, 0, 0);
                textLayout.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

                TextView nameView = new TextView(activity);
                nameView.setTextColor(Color.WHITE);
                nameView.setTextSize(14f);
                textLayout.addView(nameView);

                TextView groupView = new TextView(activity);
                groupView.setTextColor(0xFF9A9AA3);
                groupView.setTextSize(11f);
                textLayout.addView(groupView);

                row.addView(textLayout);
                holder = new ChannelRowHolder(row, num, placeholder, iv, nameView, groupView);
                row.setTag(holder);
            } else {
                row = (LinearLayout) convertView;
                holder = (ChannelRowHolder) row.getTag();
            }

            Channel ch = getItem(position);
            holder.number.setText(String.valueOf(position + 1));
            holder.name.setText(ch.name);
            holder.group.setText(ch.group != null ? ch.group : "");
            holder.placeholder.setText(ch.name.substring(0, Math.min(2, ch.name.length())).toUpperCase());

            boolean isSelected = ch.id.equals(currentChannelId);
            row.setBackgroundColor(isSelected ? 0xFF5B4FE9 : 0x00000000);

            String logoUrl = ch.logo;
            if (logoUrl != null && (logoUrl.startsWith("http://") || logoUrl.startsWith("https://"))) {
                Bitmap cached = logoCache.get(logoUrl);
                if (cached != null) {
                    holder.logo.setImageBitmap(cached);
                    holder.logo.setVisibility(View.VISIBLE);
                    holder.placeholder.setVisibility(View.GONE);
                } else {
                    holder.logo.setTag(logoUrl);
                    holder.logo.setImageDrawable(null);
                    holder.logo.setVisibility(View.GONE);
                    holder.placeholder.setVisibility(View.VISIBLE);
                    logoExecutor.execute(() -> {
                        Bitmap bitmap = downloadLogo(logoUrl);
                        if (bitmap == null) return;
                        logoCache.put(logoUrl, bitmap);
                        mainHandler.post(() -> {
                            if (logoUrl.equals(holder.logo.getTag())) {
                                holder.logo.setImageBitmap(bitmap);
                                holder.logo.setVisibility(View.VISIBLE);
                                holder.placeholder.setVisibility(View.GONE);
                            }
                        });
                    });
                }
            } else {
                holder.logo.setImageDrawable(null);
                holder.logo.setVisibility(View.GONE);
                holder.placeholder.setVisibility(View.VISIBLE);
            }
            return row;
        }
    }

    private Bitmap downloadLogo(String logoUrl) {
        HttpURLConnection connection = null;
        try {
            URL url = new URL(logoUrl);
            String protocol = url.getProtocol();
            if (!"http".equalsIgnoreCase(protocol) && !"https".equalsIgnoreCase(protocol)) return null;
            connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(2500);
            connection.setReadTimeout(2500);
            connection.setInstanceFollowRedirects(true);
            connection.connect();
            if (connection.getResponseCode() < 200 || connection.getResponseCode() >= 300) return null;
            try (InputStream input = connection.getInputStream();
                 ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int total = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    total += count;
                    if (total > 2 * 1024 * 1024) return null;
                    output.write(buffer, 0, count);
                }
                byte[] bytes = output.toByteArray();
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
                int sample = 1;
                while (bounds.outWidth / sample > 256 || bounds.outHeight / sample > 256) sample *= 2;
                BitmapFactory.Options options = new BitmapFactory.Options();
                options.inSampleSize = sample;
                return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
            }
        } catch (Exception ignored) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    public void release() {
        stop(false);
        logoExecutor.shutdownNow();
        if (exoPlayer != null) {
            exoPlayer.release();
            exoPlayer = null;
        }
    }
}
