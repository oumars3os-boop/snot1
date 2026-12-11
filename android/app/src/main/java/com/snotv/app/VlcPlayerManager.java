package com.snotv.app;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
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

        Channel(String id, String name, String group) {
            this.id = id;
            this.name = name;
            this.group = group;
        }

        @Override
        public String toString() {
            return name;
        }
    }

    private final Activity activity;
    private final List<Channel> channels = new ArrayList<>();
    private final Set<Integer> consumedDpadKeys = new HashSet<>();
    private LibVLC libVLC;
    private MediaPlayer mediaPlayer;
    private FrameLayout overlay;
    private FrameLayout drawer;
    private VLCVideoLayout videoLayout;
    private ListView channelList;
    private ChannelAdapter channelAdapter;
    private Button closeButton;
    private View webView;
    private Runnable onClose;
    private ChannelSelectionListener channelSelectionListener;
    private PlaybackErrorListener playbackErrorListener;
    private String activeSessionId;
    private String activeUrl;
    private Map<String, String> activeHeaders = new HashMap<>();
    private String currentChannelId;
    private int selectedChannelIndex;

    public VlcPlayerManager(Context context) {
        activity = (Activity) context;
        ArrayList<String> options = new ArrayList<>();
        options.add("--no-drop-late-frames");
        options.add("--no-skip-frames");
        options.add("--rtsp-tcp");
        libVLC = new LibVLC(context, options);
        mediaPlayer = new MediaPlayer(libVLC);
        mediaPlayer.setEventListener(event -> {
            if (event.type == MediaPlayer.Event.EncounteredError
                && playbackErrorListener != null
                && activeSessionId != null) {
                String failedSessionId = activeSessionId;
                activity.runOnUiThread(() -> {
                    if (failedSessionId.equals(activeSessionId) && playbackErrorListener != null) {
                        playbackErrorListener.onPlaybackError(
                            failedSessionId,
                            "VLC n’a pas pu lire le flux. Le lien ou la session peut avoir expiré."
                        );
                    }
                });
            }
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
        if (replacingPlayback) {
            closeChannelDrawer();
            if (mediaPlayer.isPlaying()) {
                mediaPlayer.stop();
            }
        } else {
            stop(false);
        }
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

            closeButton = new Button(activity);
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
            int margin = dp(16);
            buttonParams.setMargins(margin, margin, margin, margin);
            overlay.addView(closeButton, buttonParams);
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
            if (!replacingPlayback) {
                mediaPlayer.attachViews(videoLayout, null, false, false);
            }
            Media media = new Media(libVLC, Uri.parse(activeUrl));
            try {
                media.addOption(":http-reconnect");
                addHttpOption(media, "useragent", "http-user-agent");
                addHttpOption(media, "referer", "http-referrer");
                addHttpOption(media, "cookie", "http-cookie");
                String authorization = activeHeaders.get("authorization");
                if (authorization != null && !authorization.isEmpty()) {
                    media.addOption(":http-header=Authorization: " + sanitizeHeaderValue(authorization));
                }
                mediaPlayer.setMedia(media);
            } finally {
                media.release();
            }
            mediaPlayer.play();
        } catch (RuntimeException error) {
            stop(false);
            throw error;
        }
        closeButton.requestFocus();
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
                channels.add(new Channel(id, name, item.optString("group")));
            }
        }
        if (selectedId != null) {
            currentChannelId = selectedId;
        }
        updateSelectedIndex();
        if (channelAdapter != null) {
            channelAdapter.notifyDataSetChanged();
            positionSelectedChannel();
        }
    }

    public void setCurrentChannel(String channelId) {
        currentChannelId = channelId;
        updateSelectedIndex();
        if (channelAdapter != null) {
            channelAdapter.notifyDataSetChanged();
            positionSelectedChannel();
        }
    }

    public boolean isShowing() {
        return overlay != null;
    }

    public boolean isChannelDrawerOpen() {
        return drawer != null;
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

    public boolean handleDpadKey(int keyCode, int action) {
        if (action == KeyEvent.ACTION_UP && consumedDpadKeys.remove(keyCode)) {
            return true;
        }
        if (overlay == null || action != KeyEvent.ACTION_DOWN) {
            return false;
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
        if (mediaPlayer != null) {
            if (mediaPlayer.isPlaying()) {
                mediaPlayer.stop();
            }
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
        closeButton = null;
        channelSelectionListener = null;
        playbackErrorListener = null;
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
        if (closeButton != null) {
            closeButton.requestFocus();
        }
    }

    private void selectChannel(int position) {
        if (position < 0 || position >= channels.size()) {
            return;
        }
        Channel channel = channels.get(position);
        currentChannelId = channel.id;
        selectedChannelIndex = position;
        closeChannelDrawer();
        if (channelSelectionListener != null) {
            channelSelectionListener.onChannelSelected(channel.id);
        }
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
            TextView row = convertView instanceof TextView ? (TextView) convertView : new TextView(activity);
            Channel channel = getItem(position);
            row.setText(channel.group.isEmpty() ? channel.name : channel.name + "\n" + channel.group);
            row.setTextColor(Color.WHITE);
            row.setTextSize(15f);
            row.setMaxLines(2);
            row.setPadding(dp(12), dp(11), dp(10), dp(11));
            row.setFocusable(true);
            row.setBackgroundColor(position == selectedChannelIndex ? 0x665B4FE9 : Color.TRANSPARENT);
            return row;
        }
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
