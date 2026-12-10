package com.snotv.app;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.net.Uri;
import android.view.Gravity;
import android.widget.Button;
import android.widget.FrameLayout;
import org.videolan.libvlc.Media;
import org.videolan.libvlc.LibVLC;
import org.videolan.libvlc.MediaPlayer;
import org.videolan.libvlc.util.VLCVideoLayout;
import java.util.ArrayList;

public class VlcPlayerManager {
    private final Activity activity;
    private LibVLC libVLC;
    private MediaPlayer mediaPlayer;
    private FrameLayout overlay;
    private Runnable onClose;

    public VlcPlayerManager(Context context) {
        activity = (Activity) context;
        ArrayList<String> options = new ArrayList<>();
        options.add("--no-drop-late-frames");
        options.add("--no-skip-frames");
        options.add("--rtsp-tcp");
        libVLC = new LibVLC(context, options);
        mediaPlayer = new MediaPlayer(libVLC);
    }

    public void play(String url, Runnable closeListener) {
        if (!url.startsWith("https://") && !url.startsWith("http://")) {
            throw new IllegalArgumentException("VLC accepte uniquement une URL HTTP ou HTTPS.");
        }
        stop(false);
        onClose = closeListener;

        FrameLayout root = activity.findViewById(android.R.id.content);
        overlay = new FrameLayout(activity);
        overlay.setBackgroundColor(Color.BLACK);

        VLCVideoLayout videoLayout = new VLCVideoLayout(activity, null);
        overlay.addView(videoLayout, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));

        Button closeButton = new Button(activity);
        closeButton.setText("×");
        closeButton.setTextSize(24);
        closeButton.setTextColor(Color.WHITE);
        closeButton.setBackgroundColor(0x99000000);
        closeButton.setOnClickListener(view -> stop());
        FrameLayout.LayoutParams buttonParams = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.TOP | Gravity.END
        );
        int margin = (int) (16 * activity.getResources().getDisplayMetrics().density);
        buttonParams.setMargins(margin, margin, margin, margin);
        overlay.addView(closeButton, buttonParams);
        root.addView(overlay, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));

        mediaPlayer.attachViews(videoLayout, null, false, false);
        Media media = new Media(libVLC, Uri.parse(url));
        media.addOption(":http-reconnect");
        mediaPlayer.setMedia(media);
        media.release();
        mediaPlayer.play();
    }

    public MediaPlayer getMediaPlayer() {
        return mediaPlayer;
    }

    public boolean isShowing() {
        return overlay != null;
    }

    public void stop() {
        stop(true);
    }

    private void stop(boolean notify) {
        if (mediaPlayer != null) {
            if (mediaPlayer.isPlaying()) mediaPlayer.stop();
            mediaPlayer.detachViews();
        }
        if (overlay != null) {
            FrameLayout root = activity.findViewById(android.R.id.content);
            root.removeView(overlay);
            overlay = null;
        }
        Runnable listener = onClose;
        onClose = null;
        if (notify && listener != null) listener.run();
    }

    public void release() {
        stop(false);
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
