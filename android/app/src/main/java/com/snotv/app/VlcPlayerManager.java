package com.snotv.app;

import android.app.Activity;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.LocalServerSocket;
import android.net.LocalSocket;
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
import android.widget.ProgressBar;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.videolan.libvlc.LibVLC;
import org.videolan.libvlc.Media;
import org.videolan.libvlc.MediaPlayer;
import org.videolan.libvlc.util.VLCVideoLayout;

public class VlcPlayerManager {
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

    private LibVLC libVLC;
    private MediaPlayer mediaPlayer;
    private FrameLayout overlay;
    private FrameLayout drawer;
    private VLCVideoLayout videoLayout;
    private ListView channelList;
    private ChannelAdapter channelAdapter;
    private TextView statusOverlay;
    private LinearLayout bufferOverlay;
    private TextView bufferStatusText;
    private ProgressBar networkBufferBar;
    private ProgressBar playbackReadyBar;
    private View webView;
    private Runnable onClose;
    private ChannelSelectionListener channelSelectionListener;
    private PlaybackErrorListener playbackErrorListener;
    private String activeSessionId;
    private String activeUrl;
    private Map<String, String> activeHeaders = new HashMap<>();
    private String currentChannelId;
    private int selectedChannelIndex;
    private String playbackStatus = "";
    private String numberBuffer = "";
    private int playbackGeneration;
    private int playbackAttempt;
    private int playbackEventAttempt;
    private Runnable playbackWatchdog;
    private Runnable playbackRetryTask;
    private boolean playbackRetryPending;
    private boolean playbackFailureReported;
    private boolean networkAvailable = true;
    private boolean hasVideoOutput;
    private boolean networkStallDetected;
    private long lastPlaybackTimeMs = -1;
    private long lastPlaybackProgressAt;
    private long nextRecoveryAttemptAt;
    private Runnable numberInputCommit;
    private Runnable overlayTimeout;
    private Runnable playbackHealthCheck;
    private Runnable networkLossTimeout;
    private int networkBufferPercent;

    // --- Dual-Thread Buffer / Local Proxy Engine ---
    private LocalServerSocket localServerSocket;
    private Thread proxyServerThread;
    private Thread bufferDownloadThread;
    private final AtomicBoolean isDownloading = new AtomicBoolean(false);
    private final ConcurrentLinkedQueue<byte[]> bufferQueue = new ConcurrentLinkedQueue<>();
    private long bufferedBytesCount = 0;
    private static final long MAX_BUFFER_BYTES = 10 * 1024 * 1024; // ~10MB (30-40s ahead buffer cache)

    public VlcPlayerManager(Context context) {
        activity = (Activity) context;
        ArrayList<String> options = new ArrayList<>();
        options.add("--rtsp-tcp");
        options.add("--network-caching=2000");
        options.add("--live-caching=2000");
        libVLC = new LibVLC(context, options);
        createMediaPlayer(0);
        startLocalProxyServer();
    }

    private void startLocalProxyServer() {
        try {
            localServerSocket = new LocalServerSocket("snot_stream_proxy_" + System.currentTimeMillis());
            String localName = localServerSocket.getLocalSocketAddress().getName();
            Log.d(TAG_NET, "Proxy local démarré sur socket: " + localName);
            proxyServerThread = new Thread(() -> {
                while (!Thread.currentThread().isInterrupted() && localServerSocket != null) {
                    try {
                        LocalSocket clientSocket = localServerSocket.accept();
                        if (clientSocket != null) {
                            handleProxyClient(clientSocket);
                        }
                    } catch (Exception e) {
                        Log.e(TAG_NET, "Erreur accept socket proxy: " + e.getMessage());
                        break;
                    }
                }
            }, "SnotProxyServer");
            proxyServerThread.start();
        } catch (Exception e) {
            Log.e(TAG_NET, "Impossible de démarrer le serveur proxy local: " + e.getMessage());
        }
    }

    private void handleProxyClient(LocalSocket clientSocket) {
        new Thread(() -> {
            Log.d(TAG_VID, "Client VLC connecté au buffer local.");
            try (OutputStream out = clientSocket.getOutputStream()) {
                while (!Thread.currentThread().isInterrupted() && isDownloading.get()) {
                    byte[] chunk = bufferQueue.poll();
                    if (chunk != null) {
                        out.write(chunk);
                        out.flush();
                        bufferedBytesCount = Math.max(0, bufferedBytesCount - chunk.length);
                    } else {
                        try {
                            Thread.sleep(15);
                        } catch (InterruptedException ie) {
                            break;
                        }
                    }
                }
            } catch (Exception e) {
                Log.w(TAG_VID, "Client VLC déconnecté du buffer: " + e.getMessage());
            } finally {
                try {
                    clientSocket.close();
                } catch (IOException ignored) {}
            }
        }, "SnotProxyClientHandler").start();
    }

    private void startBufferDownloader(String urlStr, Map<String, String> headers) {
        stopBufferDownloader();
        isDownloading.set(true);
        bufferQueue.clear();
        bufferedBytesCount = 0;

        bufferDownloadThread = new Thread(() -> {
            int attempt = 0;
            while (isDownloading.get() && !Thread.currentThread().isInterrupted()) {
                HttpURLConnection connection = null;
                try {
                    attempt++;
                    Log.d(TAG_NET, "[SnotNetwork] Connexion au flux (tentative " + attempt + "): " + urlStr);
                    URL url = new URL(urlStr);
                    connection = (HttpURLConnection) url.openConnection();
                    connection.setConnectTimeout(10000); // 10s timeout propre
                    connection.setReadTimeout(15000);    // 15s timeout de lecture
                    connection.setInstanceFollowRedirects(true);
                    for (Map.Entry<String, String> entry : headers.entrySet()) {
                        connection.setRequestProperty(entry.getKey(), entry.getValue());
                    }
                    connection.connect();

                    int responseCode = connection.getResponseCode();
                    Log.d(TAG_NET, "[SnotNetwork] Code HTTP reçu: " + responseCode);

                    if (responseCode == 401 || responseCode == 403 || responseCode == 410) {
                        Log.e(TAG_NET, "[SnotNetwork] Lien IPTV expiré ou rejeté (HTTP " + responseCode + "). Déclenchement du fallback.");
                        mainHandler.post(this::reportPlaybackFailure);
                        break;
                    }

                    if (responseCode < 200 || responseCode >= 300) {
                        throw new IOException("Erreur serveur HTTP " + responseCode);
                    }

                    attempt = 0;
                    try (InputStream in = connection.getInputStream()) {
                        byte[] buffer = new byte[32768];
                        int read;
                        while (isDownloading.get() && (read = in.read(buffer)) != -1) {
                            byte[] chunk = new byte[read];
                            System.arraycopy(buffer, 0, chunk, 0, read);
                            bufferQueue.add(chunk);
                            bufferedBytesCount += read;

                            while (bufferedBytesCount > MAX_BUFFER_BYTES && isDownloading.get()) {
                                byte[] dropped = bufferQueue.poll();
                                if (dropped != null) {
                                    bufferedBytesCount -= dropped.length;
                                }
                            }
                            Log.d(TAG_BUF, "[SnotBuffer] Buffer en avance — paquets en attente: " + bufferQueue.size() + ", taille: " + (bufferedBytesCount / 1024) + " Ko");
                        }
                    }
                } catch (Exception e) {
                    Log.w(TAG_NET, "[SnotNetwork] Interruption réseau / timeout: " + e.getMessage() + ". Reconnexion automatique dans 2s...");
                    try {
                        Thread.sleep(2000);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        break;
                    }
                } finally {
                    if (connection != null) {
                        connection.disconnect();
                    }
                }
            }
        }, "SnotBufferDownloader");
        bufferDownloadThread.start();
    }

    private void stopBufferDownloader() {
        isDownloading.set(false);
        if (bufferDownloadThread != null) {
            bufferDownloadThread.interrupt();
            bufferDownloadThread = null;
        }
        bufferQueue.clear();
        bufferedBytesCount = 0;
    }

    private void createMediaPlayer(int generation) {
        if (mediaPlayer != null) {
            try {
                mediaPlayer.release();
            } catch (RuntimeException ignored) {
            }
        }
        mediaPlayer = new MediaPlayer(libVLC);
        playbackEventAttempt++;
        setPlaybackEventListener(generation, playbackEventAttempt);
    }

    private void setPlaybackEventListener(int generation, int attempt) {
        MediaPlayer eventPlayer = mediaPlayer;
        eventPlayer.setEventListener(event -> {
            int eventType = event.type;
            int voutCount = eventType == MediaPlayer.Event.Vout ? event.getVoutCount() : 0;
            long playbackTimeMs = eventType == MediaPlayer.Event.TimeChanged
                ? event.getTimeChanged()
                : -1;
            int bufferPercent = eventType == MediaPlayer.Event.Buffering
                ? Math.max(0, Math.min(100, Math.round(event.getBuffering())))
                : -1;
            activity.runOnUiThread(() -> {
                if (generation == playbackGeneration
                    && attempt == playbackEventAttempt
                    && eventPlayer == mediaPlayer) {
                    handlePlaybackEvent(eventType, voutCount, playbackTimeMs, bufferPercent);
                }
            });
        });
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
            throw new IllegalArgumentException("VLC accepte uniquement une URL HTTP ou HTTPS.");
        }

        boolean replacingPlayback = overlay != null;
        cancelPlaybackTasks();
        if (replacingPlayback) {
            playbackGeneration++;
            closeChannelDrawer();
            stopMediaPlayer();
            mediaPlayer.detachViews();
        } else {
            String nextPlaybackStatus = playbackStatus;
            stop(false);
            playbackStatus = nextPlaybackStatus;
        }
        playbackAttempt = 0;
        playbackFailureReported = false;
        hasVideoOutput = false;
        networkStallDetected = false;
        networkBufferPercent = 0;
        updateBufferOverlay();
        createMediaPlayer(playbackGeneration);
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

            videoLayout = new VLCVideoLayout(activity, null);
            overlay.addView(videoLayout, new FrameLayout.LayoutParams(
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
            bufferOverlay = createBufferOverlay();
            FrameLayout.LayoutParams bufferParams = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM
            );
            bufferParams.setMargins(dp(24), 0, dp(24), dp(24));
            overlay.addView(bufferOverlay, bufferParams);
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
                    webView.setVisibility(View.GONE);
                }
            }
        }

        try {
            mediaPlayer.attachViews(videoLayout, null, false, false);
            if (networkAvailable) {
                startBufferDownloader(activeUrl, activeHeaders);
                startPlaybackAttempt(playbackGeneration);
            } else {
                updateBufferOverlay();
                scheduleNetworkLossTimeout(playbackGeneration);
            }
        } catch (RuntimeException error) {
            stop(false);
            throw error;
        }
        overlay.requestFocus();
    }

    private void startPlaybackAttempt(int generation) {
        if (generation != playbackGeneration || mediaPlayer == null || localServerSocket == null) {
            return;
        }
        if (!networkAvailable) {
            return;
        }
        playbackRetryPending = false;
        playbackAttempt++;
        hasVideoOutput = false;
        lastPlaybackTimeMs = -1;
        lastPlaybackProgressAt = SystemClock.elapsedRealtime();
        playbackEventAttempt++;
        setPlaybackEventListener(generation, playbackEventAttempt);

        String proxyStreamUrl = "local-socket:" + localServerSocket.getLocalSocketAddress().getName();
        Log.d(TAG_VID, "[SnotVideo] Lancement de la lecture VLC depuis le buffer local: " + proxyStreamUrl);

        Media media = new Media(libVLC, Uri.parse(proxyStreamUrl));
        try {
            media.addOption(":network-caching=500");
            media.addOption(":live-caching=500");
            mediaPlayer.setMedia(media);
            mediaPlayer.play();
            playbackWatchdog = () -> {
                if (generation == playbackGeneration && overlay != null) {
                    retryOrReportPlaybackFailure(generation);
                }
            };
            mainHandler.postDelayed(playbackWatchdog, 3000);
            schedulePlaybackHealthCheck(generation);
        } finally {
            media.release();
        }
    }

    private void handlePlaybackEvent(
        int eventType,
        int voutCount,
        long playbackTimeMs,
        int bufferPercent
    ) {
        if (overlay == null || activeSessionId == null) {
            return;
        }
        if (bufferPercent >= 0) {
            networkBufferPercent = bufferPercent;
        }
        if (eventType == MediaPlayer.Event.Vout && voutCount > 0) {
            hasVideoOutput = true;
            playbackAttempt = 0;
            playbackFailureReported = false;
            cancelPlaybackWatchdog();
            playbackRetryPending = false;
            Log.d(TAG_VID, "[SnotVideo] Sortie vidéo active (Vout OK). Flux en cours de lecture.");
        } else if (eventType == MediaPlayer.Event.TimeChanged && playbackTimeMs >= 0) {
            if (playbackTimeMs != lastPlaybackTimeMs) {
                lastPlaybackTimeMs = playbackTimeMs;
                lastPlaybackProgressAt = SystemClock.elapsedRealtime();
                playbackAttempt = 0;
                playbackFailureReported = false;
                if (networkStallDetected && networkAvailable) {
                    networkStallDetected = false;
                    cancelNetworkLossTimeout();
                }
            }
        } else if (eventType == MediaPlayer.Event.EncounteredError) {
            Log.e(TAG_VID, "[SnotVideo] Erreur de lecture rencontrée par VLC.");
            if (hasVideoOutput) {
                schedulePlaybackStallGrace(playbackGeneration);
            } else {
                retryOrReportPlaybackFailure(playbackGeneration);
            }
        }
        updateBufferOverlay();
    }

    private void retryOrReportPlaybackFailure(int generation) {
        cancelPlaybackWatchdog();
        if (generation != playbackGeneration || overlay == null || activeSessionId == null
            || !networkAvailable) {
            return;
        }
        if (playbackRetryPending) {
            return;
        }
        if (playbackAttempt >= 3) {
            reportPlaybackFailure();
            return;
        }
        playbackRetryPending = true;
        long delay = playbackAttempt == 1 ? 500 : 1000;
        playbackRetryTask = () -> {
            playbackRetryTask = null;
            if (generation != playbackGeneration || overlay == null || mediaPlayer == null) {
                playbackRetryPending = false;
                return;
            }
            restartPlaybackPipeline(generation);
        };
        mainHandler.postDelayed(playbackRetryTask, delay);
    }

    private void restartPlaybackPipeline(int generation) {
        if (generation != playbackGeneration || overlay == null || mediaPlayer == null
            || videoLayout == null || !networkAvailable) {
            playbackRetryPending = false;
            return;
        }
        try {
            stopMediaPlayer();
            mediaPlayer.detachViews();
            createMediaPlayer(generation);
            mediaPlayer.attachViews(videoLayout, null, false, false);
            startBufferDownloader(activeUrl, activeHeaders);
            startPlaybackAttempt(generation);
        } catch (RuntimeException error) {
            playbackRetryPending = false;
            reportPlaybackFailure();
        }
    }

    public boolean boostPlayback() {
        if (overlay == null || activeUrl == null) {
            return false;
        }
        if (!networkAvailable) {
            showTransientMessage("Réseau indisponible : reconnexion en attente.", 3000);
            return false;
        }
        playbackGeneration++;
        cancelPlaybackTasks();
        playbackAttempt = 0;
        playbackFailureReported = false;
        playbackRetryPending = true;
        int generation = playbackGeneration;
        playbackRetryTask = () -> {
            playbackRetryTask = null;
            restartPlaybackPipeline(generation);
        };
        mainHandler.postDelayed(playbackRetryTask, 150);
        showTransientMessage("Nettoyage du lecteur et relance du flux…", 2500);
        return true;
    }

    private void schedulePlaybackHealthCheck(int generation) {
        cancelPlaybackHealthCheck();
        playbackHealthCheck = () -> {
            playbackHealthCheck = null;
            if (generation != playbackGeneration || overlay == null || activeSessionId == null
                || !networkAvailable || mediaPlayer == null) {
                return;
            }
            long now = SystemClock.elapsedRealtime();
            if (playbackFailureReported) {
                if (now >= nextRecoveryAttemptAt) {
                    playbackAttempt = 0;
                    playbackRetryPending = true;
                    playbackRetryTask = () -> {
                        playbackRetryTask = null;
                        restartPlaybackPipeline(generation);
                    };
                    mainHandler.postDelayed(playbackRetryTask, 350);
                    nextRecoveryAttemptAt = now + 30000;
                }
            } else if (hasVideoOutput) {
                long currentTimeMs = mediaPlayer.getTime();
                if (currentTimeMs >= 0 && currentTimeMs != lastPlaybackTimeMs) {
                    lastPlaybackTimeMs = currentTimeMs;
                    lastPlaybackProgressAt = now;
                    playbackAttempt = 0;
                    playbackFailureReported = false;
                } else if (now - lastPlaybackProgressAt >= 8000) {
                    schedulePlaybackStallGrace(generation);
                }
                if (now - lastPlaybackProgressAt < 16000) {
                    playbackAttempt = 0;
                    playbackFailureReported = false;
                }
            } else if (!mediaPlayer.isPlaying()) {
                retryOrReportPlaybackFailure(generation);
            }
            if (overlay != null && generation == playbackGeneration) {
                schedulePlaybackHealthCheck(generation);
            }
        };
        mainHandler.postDelayed(playbackHealthCheck, 8000);
    }

    private void cancelPlaybackHealthCheck() {
        if (playbackHealthCheck != null) {
            mainHandler.removeCallbacks(playbackHealthCheck);
            playbackHealthCheck = null;
        }
    }

    private void schedulePlaybackStallGrace(int generation) {
        if (networkStallDetected || !networkAvailable) {
            return;
        }
        networkStallDetected = true;
        updateBufferOverlay();
        scheduleNetworkLossTimeout(generation);
    }

    private void scheduleNetworkLossTimeout(int generation) {
        cancelNetworkLossTimeout();
        networkLossTimeout = () -> {
            networkLossTimeout = null;
            if (generation != playbackGeneration || overlay == null || activeSessionId == null) {
                return;
            }
            if (!hasVideoOutput || networkStallDetected) {
                reportPlaybackFailure();
            }
        };
        mainHandler.postDelayed(networkLossTimeout, 30000);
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
                    showTransientMessage("Réseau rétabli — reprise du flux", 2500);
                    if (playbackFailureReported || networkStallDetected) {
                        playbackGeneration++;
                        cancelPlaybackTasks();
                        int generation = playbackGeneration;
                        restartPlaybackPipeline(generation);
                    } else if (mediaPlayer != null && !mediaPlayer.isPlaying()) {
                        mediaPlayer.play();
                    }
                } else {
                    showTransientMessage("Réseau coupé — mise en attente...", 3000);
                    updateBufferOverlay();
                    scheduleNetworkLossTimeout(playbackGeneration);
                }
            });
        }
    }

    private void stopMediaPlayer() {
        stopBufferDownloader();
        if (mediaPlayer != null) {
            try {
                mediaPlayer.stop();
                mediaPlayer.setMedia(null);
            } catch (RuntimeException ignored) {
            }
        }
    }

    private void cancelPlaybackTasks() {
        cancelPlaybackWatchdog();
        cancelPlaybackHealthCheck();
        cancelNetworkLossTimeout();
        if (playbackRetryTask != null) {
            mainHandler.removeCallbacks(playbackRetryTask);
            playbackRetryTask = null;
        }
    }

    private void cancelPlaybackWatchdog() {
        if (playbackWatchdog != null) {
            mainHandler.removeCallbacks(playbackWatchdog);
            playbackWatchdog = null;
        }
    }

    private void reportPlaybackFailure() {
        if (playbackFailureReported || activeSessionId == null) {
            return;
        }
        playbackFailureReported = true;
        stopBufferDownloader();
        String sessionId = activeSessionId;
        PlaybackErrorListener listener = playbackErrorListener;
        activity.runOnUiThread(() -> {
            stop(false);
            if (listener != null) {
                listener.onPlaybackError(sessionId, "Échec de lecture ou lien IPTV expiré.");
            }
        });
    }

    public void stop() {
        stop(true);
    }

    public void stop(boolean notifyClose) {
        cancelPlaybackTasks();
        stopBufferDownloader();
        playbackGeneration++;
        activeSessionId = null;
        activeUrl = null;
        hasVideoOutput = false;
        networkStallDetected = false;
        networkBufferPercent = 0;
        if (mediaPlayer != null) {
            try {
                mediaPlayer.stop();
                mediaPlayer.setMedia(null);
                mediaPlayer.detachViews();
            } catch (RuntimeException ignored) {
            }
        }
        if (overlay != null) {
            FrameLayout root = activity.findViewById(android.R.id.content);
            root.removeView(overlay);
            overlay = null;
            videoLayout = null;
            statusOverlay = null;
            bufferOverlay = null;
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

    // --- Channel Drawer & Zapping methods ---
    public boolean isShowing() {
        return overlay != null;
    }

    public boolean handleBack() {
        if (drawer != null) {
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
        channelSelectionListener = selectionListener;
    }

    public void setCurrentChannel(String channelId) {
        currentChannelId = channelId;
    }

    public void setPlaybackStatus(String status) {
        playbackStatus = status == null ? "" : status;
    }

    public void onNetworkAvailabilityChangedNetwork(boolean available) {
        networkAvailable = available;
    }

    private void showTransientMessage(String message, long durationMs) {
        if (statusOverlay == null) {
            return;
        }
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

    private String sanitizeHeaderValue(String val) {
        if (val == null) return "";
        return val.replace("\r", "").replace("\n", "").trim();
    }

    // --- Channel Drawer Implementation ---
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
            if (keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER) {
                consumedDpadKeys.add(keyCode);
                int pos = channelList != null ? channelList.getSelectedItemPosition() : selectedChannelIndex;
                if (pos == ListView.INVALID_POSITION) pos = selectedChannelIndex;
                closeChannelDrawer();
                selectChannel(pos);
                return true;
            }
            return false;
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_UP || keyCode == KeyEvent.KEYCODE_DPAD_DOWN) {
            consumedDpadKeys.add(keyCode);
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
            consumedDpadKeys.add(keyCode);
            showPlaybackStatus();
            return true;
        }
        return false;
    }

    public MediaPlayer getMediaPlayer() {
        return mediaPlayer;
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

    private void showPlaybackStatus() {
        if (channels.isEmpty()) return;
        updateSelectedIndex();
        Channel current = null;
        for (Channel c : channels) {
            if (c.id.equals(currentChannelId)) {
                current = c;
                break;
            }
        }
        String info = (current != null ? current.name : "Canal #" + (selectedChannelIndex + 1)) + (playbackStatus.isEmpty() ? "" : " — " + playbackStatus);
        showTransientMessage(info, 3500);
    }

    // La liste se ferme seule 3 secondes après le dernier appui.
    private final Runnable drawerTimeout = () -> {
        closeChannelDrawer();
    };

    private void scheduleDrawerClose() {
        mainHandler.removeCallbacks(drawerTimeout);
        mainHandler.postDelayed(drawerTimeout, 3000);
    }

    private void openChannelDrawer() {
        if (overlay == null || drawer != null) {
            return;
        }
        drawer = new FrameLayout(activity);
        drawer.setBackgroundColor(0xD9000000);
        drawer.setElevation(1100f * activity.getResources().getDisplayMetrics().density);

        LinearLayout content = new LinearLayout(activity);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(16), dp(16), dp(16), dp(16));

        TextView heading = new TextView(activity);
        heading.setText("Sélection des chaînes");
        heading.setTextColor(Color.WHITE);
        heading.setTextSize(18f);
        heading.setPadding(dp(8), dp(4), dp(8), dp(12));
        content.addView(heading, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        channelList = new ListView(activity);
        channelList.setChoiceMode(ListView.CHOICE_MODE_SINGLE);
        channelList.setSelector(new ColorDrawable(Color.TRANSPARENT));
        channelList.setFocusable(true);
        channelList.setFocusableInTouchMode(true);
        channelAdapter = new ChannelAdapter();
        channelList.setAdapter(channelAdapter);
        channelList.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(
                android.widget.AdapterView<?> parent,
                View view,
                int position,
                long id
            ) {
                selectedChannelIndex = position;
            }

            @Override
            public void onNothingSelected(android.widget.AdapterView<?> parent) {}
        });
        channelList.setOnItemClickListener((parent, view, position, id) -> {
            closeChannelDrawer();
            selectChannel(position);
        });
        content.addView(channelList, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0,
            1f
        ));

        Button boostButton = new Button(activity);
        boostButton.setText("Optimiser le lecteur");
        boostButton.setFocusable(true);
        boostButton.setOnClickListener(view -> boostPlayback());
        content.addView(boostButton, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        TextView hint = new TextView(activity);
        hint.setText("↑ ↓ Parcourir   OK Choisir   Retour Fermer");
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
        overlay.addView(drawer, new FrameLayout.LayoutParams(
            drawerParams
        ));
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
        if (channelList == null || channels.isEmpty()) {
            return;
        }
        channelList.post(() -> {
            if (channelList == null || channels.isEmpty()) {
                return;
            }
            int topMargin = Math.max(dp(16), (channelList.getHeight() - dp(64)) / 2);
            channelList.setSelectionFromTop(selectedChannelIndex, topMargin);
            if (!channelList.hasFocus()) {
                channelList.requestFocus();
            }
        });
    }

    private void closeChannelDrawer() {
        mainHandler.removeCallbacks(drawerTimeout);
        if (drawer == null) {
            return;
        }
        overlay.removeView(drawer);
        drawer = null;
        if (channelList != null) {
            channelList.setAdapter(null);
            channelList = null;
        }
        if (overlay != null) {
            overlay.requestFocus();
        }
    }

    private void selectChannel(int position) {
        if (position < 0 || position >= channels.size()) {
            return;
        }
        Channel channel = channels.get(position);
        currentChannelId = channel.id;
        selectedChannelIndex = position;
        updateVisibleStatus();
        closeChannelDrawer();
        if (channelSelectionListener != null) {
            channelSelectionListener.onChannelSelected(channel.id);
        }
    }

    private void zapChannel(int delta) {
        if (channels.isEmpty()) {
            return;
        }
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

    private LinearLayout createBufferOverlay() {
        LinearLayout container = new LinearLayout(activity);
        container.setOrientation(LinearLayout.VERTICAL);
        container.setPadding(dp(14), dp(10), dp(14), dp(10));
        container.setBackgroundColor(0xCC111111);
        container.setVisibility(View.GONE);

        bufferStatusText = new TextView(activity);
        bufferStatusText.setTextColor(Color.WHITE);
        bufferStatusText.setTextSize(12f);
        container.addView(bufferStatusText, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        TextView networkLabel = new TextView(activity);
        networkLabel.setText("Analyse / préchargement du flux");
        networkLabel.setTextColor(0xFFE0E0E0);
        networkLabel.setTextSize(10f);
        container.addView(networkLabel);
        networkBufferBar = createProgressBar();
        container.addView(networkBufferBar, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            dp(6)
        ));

        TextView playbackLabel = new TextView(activity);
        playbackLabel.setText("Sortie vidéo");
        playbackLabel.setTextColor(0xFFE0E0E0);
        playbackLabel.setTextSize(10f);
        playbackLabel.setPadding(0, dp(5), 0, 0);
        container.addView(playbackLabel);
        playbackReadyBar = createProgressBar();
        container.addView(playbackReadyBar, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            dp(6)
        ));
        return container;
    }

    private ProgressBar createProgressBar() {
        ProgressBar progress = new ProgressBar(
            activity,
            null,
            android.R.attr.progressBarStyleHorizontal
        );
        progress.setMax(100);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(0xFF49D17D));
        progress.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0xFF44444A));
        return progress;
    }

    private void updateBufferOverlay() {
        if (bufferOverlay == null || networkBufferBar == null || playbackReadyBar == null) {
            return;
        }
        networkBufferBar.setProgress(networkAvailable ? networkBufferPercent : 0);
        playbackReadyBar.setProgress(hasVideoOutput ? 100 : 0);
        if (!networkAvailable) {
            bufferStatusText.setText("Réseau coupé — maintien du buffer pendant 30 secondes");
            bufferOverlay.setVisibility(View.VISIBLE);
        } else if (networkStallDetected) {
            bufferStatusText.setText("Flux interrompu — attente de reprise pendant 30 secondes");
            bufferOverlay.setVisibility(View.VISIBLE);
        } else if (!hasVideoOutput || networkBufferPercent < 100) {
            bufferStatusText.setText("Analyse du flux et préchargement…");
            bufferOverlay.setVisibility(View.VISIBLE);
        } else {
            bufferOverlay.setVisibility(View.GONE);
        }
    }

    private class ChannelAdapter extends BaseAdapter {
        @Override
        public int getCount() {
            return channels.size();
        }

        @Override
        public Channel getItem(int position) {
            return channels.get(position);
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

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

            boolean isSelected = position == selectedChannelIndex || ch.id.equals(currentChannelId);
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
                        if (bitmap == null) {
                            return;
                        }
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
            if (!"http".equalsIgnoreCase(protocol) && !"https".equalsIgnoreCase(protocol)) {
                return null;
            }
            connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(2500);
            connection.setReadTimeout(2500);
            connection.setInstanceFollowRedirects(true);
            connection.connect();
            if (connection.getResponseCode() < 200 || connection.getResponseCode() >= 300) {
                return null;
            }
            try (InputStream input = connection.getInputStream();
                 ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int total = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    total += count;
                    if (total > 2 * 1024 * 1024) {
                        return null;
                    }
                    output.write(buffer, 0, count);
                }
                byte[] bytes = output.toByteArray();
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
                int sample = 1;
                while (bounds.outWidth / sample > 256 || bounds.outHeight / sample > 256) {
                    sample *= 2;
                }
                BitmapFactory.Options options = new BitmapFactory.Options();
                options.inSampleSize = sample;
                return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
            }
        } catch (Exception ignored) {
            return null;
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    public void release() {
        stop(false);
        stopBufferDownloader();
        if (localServerSocket != null) {
            try {
                localServerSocket.close();
            } catch (IOException ignored) {}
            localServerSocket = null;
        }
        logoExecutor.shutdownNow();
        if (mediaPlayer != null) {
            mediaPlayer.release();
            mediaPlayer = null;
        }
        if (libVLC != null) {
            libVLC.release();
            libVLC = null;
        }
    }
}
