package com.snotv.app;

import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private VlcPlayerManager vlcPlayerManager;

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
            if (vlcPlayerManager.handleDpadKey(event.getKeyCode(), event.getAction())) {
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private void handleBackPressed() {
        if (vlcPlayerManager != null && vlcPlayerManager.handleBack()) {
            return;
        }
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(
                "(function() { return (typeof window.__handleBackPress === 'function') ? window.__handleBackPress() : false; })();",
                value -> {
                    if ("true".equals(value)) {
                        return;
                    }

                    runOnUiThread(() -> {
                        if (getBridge() != null && getBridge().getWebView() != null
                            && getBridge().getWebView().canGoBack()) {
                            getBridge().getWebView().goBack();
                        } else {
                            cleanupAndExit();
                        }
                    });
                }
            );
        } else {
            cleanupAndExit();
        }
    }

    public void playVlc(
        String url,
        String sessionId,
        Runnable onClose,
        VlcPlayerManager.ChannelSelectionListener onChannelSelected
    ) {
        vlcPlayerManager.play(url, sessionId, () -> {
            restoreSystemUi();
            onClose.run();
        }, onChannelSelected);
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
    }

    @Override
    public void onDestroy() {
        if (vlcPlayerManager != null) {
            vlcPlayerManager.release();
        }
        super.onDestroy();
    }
}
