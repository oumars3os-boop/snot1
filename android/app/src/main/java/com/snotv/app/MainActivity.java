package com.snotv.app;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.content.ComponentName;
import android.content.Intent;
import android.content.IntentFilter;
import android.app.admin.DevicePolicyManager;
import android.app.role.RoleManager;
import android.provider.Settings;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import java.util.Map;

public class MainActivity extends BridgeActivity {

    private static final String TAG = "SnotMainActivity";
    private static final int REQUEST_HOME_ROLE = 401;
    private VlcPlayerManager vlcPlayerManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private boolean backPressInProgress;
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private boolean networkCallbackRegistered;
    private boolean kioskConfigured;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(VlcPlayerPlugin.class);
        registerPlugin(AdminProgramsPlugin.class);
        registerPlugin(AuthSessionBridgePlugin.class);
        registerPlugin(SystemYouTubePlugin.class);
        super.onCreate(savedInstanceState);

        configureWebViewForSession();
        vlcPlayerManager = new VlcPlayerManager(this);
        connectivityManager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        updateNetworkAvailability(isNetworkAvailable());
        registerNetworkCallback();
        configureManagedLauncher();
        requestHomeRoleIfNeeded();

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
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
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

    public boolean boostVlcPlayback() {
        return vlcPlayerManager != null && vlcPlayerManager.boostPlayback();
    }

    private void configureWebViewForSession() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        WebView webView = getBridge().getWebView();
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.flush();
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
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void cleanupAndExit() {
        if (vlcPlayerManager != null && vlcPlayerManager.isShowing()) {
            vlcPlayerManager.stop();
        }
        finish();
    }

    @Override
    public void onDestroy() {
        if (networkCallbackRegistered && connectivityManager != null && networkCallback != null) {
            try {
                connectivityManager.unregisterNetworkCallback(networkCallback);
            } catch (IllegalArgumentException error) {
                Log.w(TAG, "Impossible de désinscrire le suivi réseau.", error);
            }
            networkCallbackRegistered = false;
        }
        if (vlcPlayerManager != null) {
            vlcPlayerManager.release();
        }
        super.onDestroy();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (kioskConfigured) {
            DevicePolicyManager policy = (DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
            if (policy != null && policy.isLockTaskPermitted(getPackageName())) {
                try {
                    startLockTask();
                } catch (RuntimeException error) {
                    Log.e(TAG, "Impossible d'activer le mode kiosk verrouillé.", error);
                }
            }
        }
    }

    private void configureManagedLauncher() {
        DevicePolicyManager policy = (DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
        if (policy == null || !policy.isDeviceOwnerApp(getPackageName())) {
            return;
        }
        ComponentName admin = new ComponentName(this, KioskDeviceAdminReceiver.class);
        IntentFilter homeFilter = new IntentFilter(Intent.ACTION_MAIN);
        homeFilter.addCategory(Intent.CATEGORY_HOME);
        homeFilter.addCategory(Intent.CATEGORY_DEFAULT);
        try {
            policy.setLockTaskPackages(admin, new String[] { getPackageName() });
            policy.addPersistentPreferredActivity(
                admin,
                homeFilter,
                new ComponentName(this, MainActivity.class)
            );
            kioskConfigured = true;
        } catch (SecurityException | IllegalArgumentException error) {
            Log.e(TAG, "La configuration launcher/kiosk gérée a échoué.", error);
            Toast.makeText(this, "Configuration kiosk incomplète.", Toast.LENGTH_LONG).show();
        }
    }

    private void requestHomeRoleIfNeeded() {
        if (kioskConfigured) {
            return;
        }
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
            RoleManager roleManager = getSystemService(RoleManager.class);
            if (roleManager != null && roleManager.isRoleHeld(RoleManager.ROLE_HOME)) {
                return;
            }
            if (roleManager == null || !roleManager.isRoleAvailable(RoleManager.ROLE_HOME)) {
                openHomeSettings();
                return;
            }
            try {
                startActivityForResult(
                    roleManager.createRequestRoleIntent(RoleManager.ROLE_HOME),
                    REQUEST_HOME_ROLE
                );
            } catch (RuntimeException error) {
                Log.e(TAG, "Impossible de demander le rôle launcher HOME.", error);
                openHomeSettings();
            }
            return;
        }
        openHomeSettings();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_HOME_ROLE && android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
            RoleManager roleManager = getSystemService(RoleManager.class);
            if (roleManager != null && !roleManager.isRoleHeld(RoleManager.ROLE_HOME)) {
                Toast.makeText(this, "Sélectionnez SNOT comme application d'accueil dans les paramètres.", Toast.LENGTH_LONG).show();
                openHomeSettings();
            }
        }
    }

    private void openHomeSettings() {
        Intent intent = new Intent(Settings.ACTION_HOME_SETTINGS);
        try {
            startActivity(intent);
        } catch (RuntimeException error) {
            Log.w(TAG, "Les paramètres d'application d'accueil ne sont pas accessibles.", error);
            Toast.makeText(this, "Définissez SNOT comme application d'accueil dans les paramètres Android.", Toast.LENGTH_LONG).show();
        }
    }

    private void registerNetworkCallback() {
        if (connectivityManager == null) {
            return;
        }
        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                updateNetworkAvailability(true);
            }

            @Override
            public void onLost(Network network) {
                mainHandler.postDelayed(() -> updateNetworkAvailability(isNetworkAvailable()), 400);
            }

            @Override
            public void onCapabilitiesChanged(Network network, NetworkCapabilities capabilities) {
                if (capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) {
                    updateNetworkAvailability(true);
                } else {
                    mainHandler.postDelayed(() -> updateNetworkAvailability(isNetworkAvailable()), 400);
                }
            }
        };
        NetworkRequest request = new NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build();
        try {
            connectivityManager.registerNetworkCallback(request, networkCallback);
            networkCallbackRegistered = true;
        } catch (RuntimeException error) {
            Log.e(TAG, "Impossible d'enregistrer le suivi réseau.", error);
        }
    }

    private boolean isNetworkAvailable() {
        if (connectivityManager == null) {
            return false;
        }
        android.net.NetworkInfo info = connectivityManager.getActiveNetworkInfo();
        return info != null && info.isConnected();
    }

    private void updateNetworkAvailability(boolean available) {
        if (vlcPlayerManager != null) {
            runOnUiThread(() -> {
                if (vlcPlayerManager != null) {
                    vlcPlayerManager.onNetworkAvailabilityChanged(available);
                }
            });
        }
    }
}
