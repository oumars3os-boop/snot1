package com.snotv.app;

import android.os.Bundle;
import android.view.View;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private VlcPlayerManager vlcPlayerManager;
    private boolean isPlayerFullscreen = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(VlcPlayerPlugin.class);
        registerPlugin(AdminProgramsPlugin.class);
        super.onCreate(savedInstanceState);

        vlcPlayerManager = new VlcPlayerManager(this);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (isPlayerFullscreen) {
                    exitFullscreen();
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
                                if (getBridge().getWebView().canGoBack()) {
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
        });
    }

    private void exitFullscreen() {
        closeVlc();
    }

    public void playVlc(String url, Runnable onClose) {
        vlcPlayerManager.play(url, () -> {
            isPlayerFullscreen = false;
            restoreSystemUi();
            onClose.run();
        });
        isPlayerFullscreen = true;
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        );
    }

    public void closeVlc() {
        if (vlcPlayerManager != null && vlcPlayerManager.isShowing()) {
            vlcPlayerManager.stop();
        } else {
            isPlayerFullscreen = false;
            restoreSystemUi();
        }
    }

    private void restoreSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
    }

    private void cleanupAndExit() {
        if (vlcPlayerManager != null && vlcPlayerManager.getMediaPlayer() != null) {
            if (vlcPlayerManager.getMediaPlayer().isPlaying()) {
                vlcPlayerManager.getMediaPlayer().stop();
            }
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
