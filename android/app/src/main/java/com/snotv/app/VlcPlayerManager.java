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
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.videolan.libvlc.Media;
import org.videolan.libvlc.LibVLC;
import org.videolan.libvlc.MediaPlayer;
import org.videolan.libvlc.util.VLCVideoLayout;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class VlcPlayerManager {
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

    public VlcPlayerManager(Context context) {
        activity = (Activity) context;
        ArrayList<String> options = new ArrayList<>();
        // Cache court (3 s) : avec 30 s, aucune image n'apparaissait avant le watchdog de 3 s
        // et la lecture était relancée en boucle. Les images en retard peuvent être ignorées
        // pour rester fluide sur les box Android modestes.
        options.add("--rtsp-tcp");
        options.add("--network-caching=3000");
        options.add("--live-caching=3000");
        libVLC = new LibVLC(context, options);
        createMediaPlayer(0);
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
        if (generation != playbackGeneration || mediaPlayer == null || activeUrl == null) {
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
        Media media = new Media(libVLC, Uri.parse(activeUrl));
        try {
            media.addOption(":http-reconnect");
            // Cache réseau VLC modéré : les flux live ne sont pas des fichiers VOD
            // et un tampon de 120 s provoquerait un démarrage très tardif et un zapping lent.
            media.addOption(":network-caching=15000");
            media.addOption(":live-caching=15000");
            addHttpOption(media, "useragent", "http-user-agent");
            addHttpOption(media, "referer", "http-referrer");
            addHttpOption(media, "cookie", "http-cookie");
            String authorization = activeHeaders.get("authorization");
            if (authorization != null && !authorization.isEmpty()) {
                media.addOption(":http-header=Authorization: " + sanitizeHeaderValue(authorization));
            }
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

    public void onNetworkAvailabilityChanged(boolean available) {
        if (networkAvailable == available) {
            return;
        }
        networkAvailable = available;
        if (!available) {
            networkStallDetected = true;
            updateBufferOverlay();
            cancelPlaybackWatchdog();
            cancelPlaybackHealthCheck();
            if (playbackRetryTask != null) {
                mainHandler.removeCallbacks(playbackRetryTask);
                playbackRetryTask = null;
            }
            playbackRetryPending = false;
            if (overlay != null && activeSessionId != null) {
                scheduleNetworkLossTimeout(playbackGeneration);
            }
            return;
        }
        cancelNetworkLossTimeout();
        networkStallDetected = false;
        playbackFailureReported = false;
        if (overlay != null && activeSessionId != null) {
            playbackAttempt = 0;
            playbackFailureReported = false;
            playbackRetryPending = true;
            playbackRetryTask = () -> {
                playbackRetryTask = null;
                restartPlaybackPipeline(playbackGeneration);
            };
            mainHandler.postDelayed(playbackRetryTask, 350);
        }
        updateBufferOverlay();
    }

    private void scheduleNetworkLossTimeout(int generation) {
        cancelNetworkLossTimeout();
        networkLossTimeout = () -> {
            networkLossTimeout = null;
            if (generation == playbackGeneration && overlay != null && !networkAvailable) {
                showTransientMessage(
                    "Coupure réseau depuis 30 secondes. Le lecteur reste en attente de reconnexion.",
                    30000
                );
            }
        };
        mainHandler.postDelayed(networkLossTimeout, 30000);
    }

    private void schedulePlaybackStallGrace(int generation) {
        if (generation != playbackGeneration || overlay == null || networkLossTimeout != null) {
            return;
        }
        networkStallDetected = true;
        updateBufferOverlay();
        networkLossTimeout = () -> {
            networkLossTimeout = null;
            if (generation == playbackGeneration && overlay != null && networkStallDetected) {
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

    private void reportPlaybackFailure() {
        if (playbackFailureReported || playbackErrorListener == null || activeSessionId == null) {
            return;
        }
        playbackFailureReported = true;
        nextRecoveryAttemptAt = SystemClock.elapsedRealtime() + 30000;
        playbackErrorListener.onPlaybackError(
            activeSessionId,
            "La lecture VLC n’a pas pu démarrer l’image vidéo. Vérifiez le flux et la session."
        );
    }

    private void stopMediaPlayer() {
        if (mediaPlayer != null) {
            try {
                mediaPlayer.stop();
            } catch (RuntimeException ignored) {
            }
        }
    }

    private void cancelPlaybackWatchdog() {
        if (playbackWatchdog != null) {
            mainHandler.removeCallbacks(playbackWatchdog);
            playbackWatchdog = null;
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
        playbackRetryPending = false;
        if (numberInputCommit != null) {
            mainHandler.removeCallbacks(numberInputCommit);
            numberInputCommit = null;
        }
        if (overlayTimeout != null) {
            mainHandler.removeCallbacks(overlayTimeout);
            overlayTimeout = null;
        }
        numberBuffer = "";
    }

    private void addHttpOption(Media media, String header, String option) {
        String value = activeHeaders.get(header);
        if (value != null && !value.isEmpty()) {
            media.addOption(":" + option + "=" + sanitizeHeaderValue(value));
        }
    }

    private String sanitizeHeaderValue(String value) {
        return value.replace("\r", "").replace("\n", "");
    }

    public void setChannels(JSONArray jsonChannels, String selectedId) throws JSONException {
        channels.clear();
        for (int i = 0; i < jsonChannels.length(); i++) {
            JSONObject item = jsonChannels.getJSONObject(i);
            String id = item.optString("id");
            String name = item.optString("name");
            if (!id.isEmpty() && !name.isEmpty()) {
                channels.add(new Channel(
                    id,
                    name,
                    item.optString("group"),
                    item.optString("logo")
                ));
            }
        }
        if (selectedId != null) {
            currentChannelId = selectedId;
        }
        updateSelectedIndex();
        updateVisibleStatus();
        if (channelAdapter != null) {
            channelAdapter.notifyDataSetChanged();
            positionSelectedChannel();
        }
    }

    public void setCurrentChannel(String channelId) {
        currentChannelId = channelId;
        updateSelectedIndex();
        updateVisibleStatus();
        if (channelAdapter != null) {
            channelAdapter.notifyDataSetChanged();
            positionSelectedChannel();
        }
    }

    public void setPlaybackStatus(String status) {
        playbackStatus = status == null ? "" : status.trim();
        updateVisibleStatus();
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

    private void appendChannelDigit(String digit) {
        if (numberBuffer.length() >= 6) {
            numberBuffer = "";
            if (numberInputCommit != null) {
                mainHandler.removeCallbacks(numberInputCommit);
                numberInputCommit = null;
            }
            showTransientMessage("Numéro de chaîne trop long", 3000);
            return;
        }
        numberBuffer += digit;
        showTransientMessage("Saisie chaîne #" + numberBuffer, 1800);
        if (numberInputCommit != null) {
            mainHandler.removeCallbacks(numberInputCommit);
        }
        numberInputCommit = () -> {
            numberInputCommit = null;
            String entered = numberBuffer;
            numberBuffer = "";
            try {
                int channelNumber = Integer.parseInt(entered);
                if (channelNumber < 1 || channelNumber > channels.size()) {
                    showTransientMessage("Chaîne #" + channelNumber + " introuvable", 3000);
                    return;
                }
                selectChannel(channelNumber - 1);
            } catch (NumberFormatException error) {
                showTransientMessage("Numéro de chaîne invalide", 3000);
            }
        };
        mainHandler.postDelayed(numberInputCommit, 700);
    }

    private void showPlaybackStatus() {
        String channelLine = "";
        if (selectedChannelIndex >= 0 && selectedChannelIndex < channels.size()) {
            Channel channel = channels.get(selectedChannelIndex);
            channelLine = "Chaîne " + (selectedChannelIndex + 1) + " · " + channel.name;
        }
        String message = playbackStatus;
        if (!channelLine.isEmpty()) {
            message = message.isEmpty() ? channelLine : channelLine + "\n" + message;
        }
        showTransientMessage(message, 30000);
    }

    private void updateVisibleStatus() {
        if (statusOverlay != null && statusOverlay.getVisibility() == View.VISIBLE && numberBuffer.isEmpty()) {
            showPlaybackStatus();
        }
    }

    private void showTransientMessage(String message, long durationMs) {
        if (statusOverlay == null || overlay == null) {
            return;
        }
        statusOverlay.setText(message);
        statusOverlay.setVisibility(View.VISIBLE);
        if (overlayTimeout != null) {
            mainHandler.removeCallbacks(overlayTimeout);
        }
        overlayTimeout = () -> {
            if (statusOverlay != null) {
                statusOverlay.setVisibility(View.GONE);
            }
            overlayTimeout = null;
        };
        mainHandler.postDelayed(overlayTimeout, durationMs);
    }

    public boolean isShowing() {
        return overlay != null;
    }

    public boolean isChannelDrawerOpen() {
        return drawer != null;
    }

    public boolean handleBack() {
        if (overlay != null) {
            stop();
            return true;
        }
        if (drawer != null) {
            closeChannelDrawer();
            return true;
        }
        return false;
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
            if (keyCode == KeyEvent.KEYCODE_DPAD_UP || keyCode == KeyEvent.KEYCODE_DPAD_DOWN) {
                consumedDpadKeys.add(keyCode);
                moveDrawerSelection(keyCode == KeyEvent.KEYCODE_DPAD_UP ? -1 : 1);
                return true;
            }
            if (keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER) {
                consumedDpadKeys.add(keyCode);
                selectChannel(selectedChannelIndex);
                return true;
            }
            return false;
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_UP || keyCode == KeyEvent.KEYCODE_DPAD_DOWN) {
            consumedDpadKeys.add(keyCode);
            openChannelDrawer();
            return true;
        }
        // Zapping rapide sans afficher la liste : gauche = chaîne précédente, droite = suivante.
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

    public void stop() {
        stop(true);
    }

    public void stop(String sessionId) {
        if (sessionId == null || sessionId.equals(activeSessionId)) {
            stop(true);
        }
    }

    private void stop(boolean notify) {
        playbackGeneration++;
        cancelPlaybackTasks();
        if (mediaPlayer != null) {
            stopMediaPlayer();
            mediaPlayer.detachViews();
        }
        closeChannelDrawer();
        if (overlay != null) {
            FrameLayout root = activity.findViewById(android.R.id.content);
            if (root != null) {
                root.removeView(overlay);
            }
            overlay = null;
        }
        if (webView != null) {
            webView.setVisibility(View.VISIBLE);
            webView.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            webView.requestFocus();
            webView = null;
        }
        activeSessionId = null;
        activeUrl = null;
        activeHeaders.clear();
        videoLayout = null;
        statusOverlay = null;
        bufferOverlay = null;
        bufferStatusText = null;
        networkBufferBar = null;
        playbackReadyBar = null;
        networkBufferPercent = 0;
        hasVideoOutput = false;
        channelSelectionListener = null;
        playbackErrorListener = null;
        playbackStatus = "";
        channels.clear();
        currentChannelId = null;
        selectedChannelIndex = 0;
        consumedDpadKeys.clear();
        Runnable listener = onClose;
        onClose = null;
        if (notify && listener != null) {
            listener.run();
        }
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
        content.setPadding(dp(16), dp(18), dp(12), dp(12));
        TextView heading = new TextView(activity);
        heading.setText("CHAÎNES");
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
        channelList.setOnItemClickListener((parent, view, position, id) -> selectChannel(position));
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

        if (channels.isEmpty()) {
            channelList.setFocusable(false);
            heading.setText("Aucune chaîne disponible");
            return;
        }
        positionSelectedChannel();
        channelList.requestFocus();
    }

    private void moveDrawerSelection(int delta) {
        if (channels.isEmpty() || channelList == null) {
            return;
        }
        selectedChannelIndex = Math.max(0, Math.min(channels.size() - 1, selectedChannelIndex + delta));
        channelAdapter.notifyDataSetChanged();
        positionSelectedChannel();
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
        if (drawer == null) {
            return;
        }
        overlay.removeView(drawer);
        drawer = null;
        if (channelList != null) {
            channelList.setAdapter(null);
        }
        channelList = null;
        channelAdapter = null;
        if (overlay != null) {
            overlay.requestFocus();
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
        selectedChannelIndex = Math.max(0, Math.min(selectedChannelIndex, channels.size() - 1));
    }

    private int dp(int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }

    private final class ChannelAdapter extends BaseAdapter {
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
            if (convertView instanceof LinearLayout && convertView.getTag() instanceof ChannelRowHolder) {
                holder = (ChannelRowHolder) convertView.getTag();
            } else {
                LinearLayout row = new LinearLayout(activity);
                row.setOrientation(LinearLayout.HORIZONTAL);
                row.setGravity(Gravity.CENTER_VERTICAL);
                row.setPadding(dp(10), dp(10), dp(8), dp(10));

                TextView number = new TextView(activity);
                number.setTextColor(0xFFB8B8C2);
                number.setTextSize(13f);
                number.setGravity(Gravity.CENTER);
                row.addView(number, new LinearLayout.LayoutParams(dp(42), dp(44)));

                FrameLayout logoFrame = new FrameLayout(activity);
                logoFrame.setBackgroundColor(0xFF17171C);
                TextView placeholder = new TextView(activity);
                placeholder.setTextColor(0xFFB8B8C2);
                placeholder.setTextSize(12f);
                placeholder.setGravity(Gravity.CENTER);
                logoFrame.addView(placeholder, new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                ));
                ImageView logo = new ImageView(activity);
                logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
                logoFrame.addView(logo, new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                ));
                LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(dp(44), dp(44));
                logoParams.setMargins(dp(4), 0, dp(10), 0);
                row.addView(logoFrame, logoParams);

                LinearLayout labels = new LinearLayout(activity);
                labels.setOrientation(LinearLayout.VERTICAL);
                TextView name = new TextView(activity);
                name.setTextColor(Color.WHITE);
                name.setTextSize(15f);
                name.setMaxLines(1);
                name.setEllipsize(android.text.TextUtils.TruncateAt.END);
                labels.addView(name);
                TextView group = new TextView(activity);
                group.setTextColor(0xFFB8B8C2);
                group.setTextSize(12f);
                group.setMaxLines(1);
                group.setEllipsize(android.text.TextUtils.TruncateAt.END);
                labels.addView(group);
                row.addView(labels, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

                holder = new ChannelRowHolder(row, number, placeholder, logo, name, group);
                row.setTag(holder);
            }

            Channel channel = getItem(position);
            holder.number.setText(String.valueOf(position + 1));
            holder.name.setText(channel.name);
            holder.group.setText(channel.group);
            holder.group.setVisibility(channel.group.isEmpty() ? View.GONE : View.VISIBLE);
            holder.row.setFocusable(true);
            holder.row.setBackgroundColor(position == selectedChannelIndex ? 0x665B4FE9 : Color.TRANSPARENT);
            loadChannelLogo(channel, holder);
            return holder.row;
        }
    }

    private void loadChannelLogo(Channel channel, ChannelRowHolder holder) {
        String logoUrl = channel.logo;
        if (logoUrl == null || logoUrl.trim().isEmpty()) {
            holder.logo.setTag(null);
            holder.logo.setImageDrawable(null);
            holder.logo.setVisibility(View.GONE);
            holder.placeholder.setText(channel.name.substring(0, Math.min(2, channel.name.length())).toUpperCase());
            holder.placeholder.setVisibility(View.VISIBLE);
            return;
        }

        holder.placeholder.setText(channel.name.substring(0, Math.min(2, channel.name.length())).toUpperCase());
        Bitmap cached = logoCache.get(logoUrl);
        if (cached != null) {
            holder.logo.setTag(logoUrl);
            holder.logo.setImageBitmap(cached);
            holder.logo.setVisibility(View.VISIBLE);
            holder.placeholder.setVisibility(View.GONE);
            return;
        }
        if (logoUrl.equals(holder.logo.getTag())) {
            return;
        }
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
