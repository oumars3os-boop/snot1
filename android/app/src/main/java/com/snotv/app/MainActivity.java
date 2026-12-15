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
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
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
    public static final String EXTRA_RELEASE_LAUNCHER = "release_launcher";
    private static final String APP_USER_AGENT =
        "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    private static final int REQUEST_HOME_ROLE = 401;
    private VlcPlayerManager vlcPlayerManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private boolean backPressInProgress;
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private boolean networkCallbackRegistered;
    private boolean kioskConfigured;
    private static final String HOME_ALIAS = "com.snotv.app.HomeAlias";
    private static final long BACK_HOLD_RELEASE_MS = 30000;
    private Runnable backHoldRelease;
    private boolean backHoldTriggered;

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
        // À chaque lancement (icône, démarrage de l'appareil), le mode launcher est réarmé.
        setLauncherEnabled(true);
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
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // Demandé par un autre écran de l'application après un appui de 30 s sur Retour.
        if (intent != null && intent.getBooleanExtra(EXTRA_RELEASE_LAUNCHER, false)) {
            releaseLauncher();
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
            if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
                startBackHoldTimer();
            } else if (event.getAction() == KeyEvent.ACTION_UP) {
                cancelBackHoldTimer();
                if (backHoldTriggered) {
                    backHoldTriggered = false;
                    return true;
                }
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

    private void flushCookies() {
        try {
            CookieManager.getInstance().flush();
        } catch (RuntimeException error) {
            Log.w(TAG, "Impossible d'écrire les cookies sur disque.", error);
        }
    }

    @Override
    public void onPause() {
        flushCookies();
        super.onPause();
    }

    @Override
    public void onStop() {
        flushCookies();
        super.onStop();
    }

    public void playVlc(
        String url,
        String sessionId,
        Map<String, String> headers,
        Runnable onClose,
        VlcPlayerManager.ChannelSelectionListener onChannelSelected,
        VlcPlayerManager.PlaybackErrorListener onPlaybackError
    ) {
        flushCookies();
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
        // L'application se présente au site comme Android 15, quel que soit l'Android réel de l'appareil.
        settings.setUserAgentString(APP_USER_AGENT);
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
        // Comme application d'accueil, on ne quitte jamais l'écran d'accueil avec Retour.
        if (isDefaultHome()) {
            return;
        }
        finish();
    }

    private boolean isDefaultHome() {
        try {
            Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
            ResolveInfo info = getPackageManager().resolveActivity(home, PackageManager.MATCH_DEFAULT_ONLY);
            return info != null && info.activityInfo != null
                && getPackageName().equals(info.activityInfo.packageName);
        } catch (RuntimeException error) {
            return false;
        }
    }

    private void setLauncherEnabled(boolean enabled) {
        try {
            getPackageManager().setComponentEnabledSetting(
                new ComponentName(getPackageName(), HOME_ALIAS),
                enabled
                    ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                    : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP
            );
        } catch (RuntimeException error) {
            Log.w(TAG, "Impossible de changer l'état du mode launcher.", error);
        }
    }

    private void startBackHoldTimer() {
        cancelBackHoldTimer();
        backHoldTriggered = false;
        backHoldRelease = () -> {
            backHoldRelease = null;
            backHoldTriggered = true;
            releaseLauncher();
        };
        mainHandler.postDelayed(backHoldRelease, BACK_HOLD_RELEASE_MS);
    }

    private void cancelBackHoldTimer() {
        if (backHoldRelease != null) {
            mainHandler.removeCallbacks(backHoldRelease);
            backHoldRelease = null;
        }
    }

    // Retour maintenu 30 s : l'application rend la main à l'autre launcher.
    private void releaseLauncher() {
        if (vlcPlayerManager != null && vlcPlayerManager.isShowing()) {
            vlcPlayerManager.stop();
        }
        DevicePolicyManager policy = (DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
        if (policy != null && policy.isDeviceOwnerApp(getPackageName())) {
            try {
                ComponentName admin = new ComponentName(this, KioskDeviceAdminReceiver.class);
                stopLockTask();
                policy.clearPackagePersistentPreferredActivities(admin, getPackageName());
                policy.setLockTaskPackages(admin, new String[0]);
            } catch (RuntimeException error) {
                Log.w(TAG, "Libération du mode kiosque incomplète.", error);
            }
        }
        kioskConfigured = false;
        setLauncherEnabled(false);
        Toast.makeText(this, "Mode launcher désactivé.", Toast.LENGTH_LONG).show();
        try {
            Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
            home.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(home);
        } catch (RuntimeException error) {
            Log.w(TAG, "Impossible d'ouvrir l'autre launcher.", error);
        }
        // La prochaine ouverture de l'application repasse par onCreate et réarme le mode launcher.
        finishAndRemoveTask();
    }

    @Override
    public void onDestroy() {
        cancelBackHoldTimer();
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
                new ComponentName(getPackageName(), HOME_ALIAS)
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
                requestOverlayPermissionIfNeeded();
            }
        }
    }

    // Sur Android 10+, le lancement automatique au démarrage exige soit d'être l'application
    // d'accueil, soit l'autorisation « Afficher par-dessus d'autres applications ».
    private void requestOverlayPermissionIfNeeded() {
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.M
            || Settings.canDrawOverlays(this)) {
            return;
        }
        try {
            startActivity(new Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                android.net.Uri.parse("package:" + getPackageName())
            ));
        } catch (RuntimeException error) {
            Log.w(TAG, "Autorisation d'affichage par-dessus les autres applications indisponible.", error);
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
