package com.snotv.app;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import java.util.Map;

public class MainActivity extends BridgeActivity {

    private VlcPlayerManager vlcPlayerManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private boolean backPressInProgress;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(VlcPlayerPlugin.class);
        registerPlugin(AdminProgramsPlugin.class);
        super.onCreate(savedInstanceState);

        vlcPlayerManager = new VlcPlayerManager(this);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                handleBackPressed();
            }
        });
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
            if (event.getAction() == KeyEvent.ACTION_UP) {
                handleBackPressed();
            }
            return true;
        }
        if (vlcPlayerManager != null && vlcPlayerManager.isShowing()) {
            if (vlcPlayerManager.handleDpadKey(event)) {
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private void handleBackPressed() {
        if (backPressInProgress) {
            return;
        }
        backPressInProgress = true;
        mainHandler.postDelayed(() -> backPressInProgress = false, 1000);

        if (vlcPlayerManager != null && vlcPlayerManager.handleBack()) {
            return;
        }
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(
                "(function() { return (typeof window.__handleBackPress === 'function') ? window.__handleBackPress() : false; })();",
                value -> {
                    if ("true".equals(value)) {
                        mainHandler.post(() -> backPressInProgress = false);
                        return;
                    }

                    runOnUiThread(() -> {
                        if (getBridge() != null && getBridge().getWebView() != null
                            && getBridge().getWebView().canGoBack()) {
                            getBridge().getWebView().goBack();
                        } else {
                            cleanupAndExit();
                        }
                        backPressInProgress = false;
                    });
                }
            );
        } else {
            cleanupAndExit();
            backPressInProgress = false;
        }
    }

    public void playVlc(
        String url,
        String sessionId,
        Map<String, String> headers,
        Runnable onClose,
        VlcPlayerManager.ChannelSelectionListener onChannelSelected,
        VlcPlayerManager.PlaybackErrorListener onPlaybackError
    ) {
        vlcPlayerManager.play(url, sessionId, headers, () -> {
            restoreSystemUi();
            onClose.run();
        }, onChannelSelected, onPlaybackError);
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        );
    }

    public void updateVlcChannels(org.json.JSONArray channels) throws org.json.JSONException {
        if (vlcPlayerManager != null) {
            vlcPlayerManager.setChannels(channels, null);
        }
    }

    public void updateVlcCurrentChannel(String currentChannelId) {
        if (vlcPlayerManager != null) {
            vlcPlayerManager.setCurrentChannel(currentChannelId);
        }
    }

    public void updateVlcPlaybackStatus(String status) {
        if (vlcPlayerManager != null) {
            vlcPlayerManager.setPlaybackStatus(status);
        }
    }

    public void closeVlc(String sessionId) {
        if (vlcPlayerManager != null) {
            if (sessionId == null) {
                vlcPlayerManager.stop();
            } else {
                vlcPlayerManager.stop(sessionId);
            }
        }
    }

    private void restoreSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
    }

    private void cleanupAndExit() {
        if (vlcPlayerManager != null && vlcPlayerManager.isShowing()) {
            vlcPlayerManager.stop();
        }
        finish();
    }

    @Override
    public void onDestroy() {
        if (vlcPlayerManager != null) {
            vlcPlayerManager.release();
        }
        super.onDestroy();
    }
}
