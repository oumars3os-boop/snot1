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
import android.content.SharedPreferences;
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
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.CapConfig;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import java.util.Map;

public class MainActivity extends BridgeActivity {

    private static final String TAG = "SnotMainActivity";
    private static final int REQUEST_HOME_ROLE = 401;
    private static final String LAUNCHER_PREFS = "snot_launcher_preferences";
    private static final String HOME_SETUP_PROMPTED = "home_setup_prompted";
    private ExoPlayerManager exoPlayerManager;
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
        registerPlugin(ServerSwitchPlugin.class);
        selectServer();
        super.onCreate(savedInstanceState);

        watchServerErrors();
        configureWebViewForSession();
        exoPlayerManager = new ExoPlayerManager(this);
        connectivityManager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        updateNetworkAvailability(isNetworkAvailable());
        registerNetworkCallback();
        // Ne jamais réactiver automatiquement HOME : un choix utilisateur de désactivation
        // doit rester respecté après fermeture/redémarrage. L’alias reste déclaré dans le manifeste.
        configureManagedLauncher();
        requestHomeRoleIfNeeded();

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                handleBackPressed();
            }
        });
    }

    // Les deux adresses restent actives : si l'une ne répond pas, l'application passe à l'autre.
    private static final String[] SERVER_URLS = {
        "https://snot1-production.up.railway.app"
        // Adresse 2 fermée. Pour la rouvrir : ajouter , "http://135.126.194.109:3000"
    };
    private static final String SERVER_PREFS = "snot_server";
    private static final String SERVER_INDEX = "index";
    private static long lastServerSwitch;

    private int serverIndex() {
        int index = getSharedPreferences(SERVER_PREFS, MODE_PRIVATE).getInt(SERVER_INDEX, 0);
        return index >= 0 && index < SERVER_URLS.length ? index : 0;
    }

    private void selectServer() {
        config = new CapConfig.Builder(this)
            .setServerUrl(SERVER_URLS[serverIndex()])
            .setAllowNavigation(new String[] { "snot1-production.up.railway.app", "*.snot.tv" })
            .setAllowMixedContent(true)
            .setCaptureInput(true)
            .setWebContentsDebuggingEnabled(false)
            .create();
    }

    // Adresse choisie par l'administrateur pour ce client.
    void useServer(String url) {
        // Le choix fait sur l'écran de connexion passe avant l'adresse du compte.
        if (getSharedPreferences(SERVER_PREFS, MODE_PRIVATE).getBoolean("manual", false)) return;
        for (int i = 0; i < SERVER_URLS.length; i++) {
            if (!SERVER_URLS[i].equals(url) || i == serverIndex()) continue;
            // Après une panne, rester 10 minutes sur l'adresse de secours.
            if (lastServerSwitch != 0
                && android.os.SystemClock.elapsedRealtime() - lastServerSwitch < 600000) return;
            getSharedPreferences(SERVER_PREFS, MODE_PRIVATE).edit().putInt(SERVER_INDEX, i).apply();
            recreate();
            return;
        }
    }

    // Choix fait sur l'écran de connexion ; vide = automatique.
    void chooseServer(String url) {
        if (url == null || url.isEmpty()) {
            getSharedPreferences(SERVER_PREFS, MODE_PRIVATE).edit().putBoolean("manual", false).apply();
            return;
        }
        for (int i = 0; i < SERVER_URLS.length; i++) {
            if (!SERVER_URLS[i].equals(url)) continue;
            boolean change = i != serverIndex();
            lastServerSwitch = 0;
            getSharedPreferences(SERVER_PREFS, MODE_PRIVATE).edit()
                .putInt(SERVER_INDEX, i).putBoolean("manual", true).apply();
            if (change) recreate();
            return;
        }
    }

    private void watchServerErrors() {
        if (getBridge() == null) return;
        getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request.isForMainFrame()) switchServer();
            }
        });
        // La première page a pu démarrer avant la pose du client : on la recharge.
        getBridge().getWebView().loadUrl(SERVER_URLS[serverIndex()]);
    }

    private void switchServer() {
        // Une bascule toutes les 30 s au plus, pour ne pas boucler quand le réseau est coupé.
        long now = android.os.SystemClock.elapsedRealtime();
        if (!isNetworkAvailable() || (lastServerSwitch != 0 && now - lastServerSwitch < 30000)) return;
        lastServerSwitch = now;
        getSharedPreferences(SERVER_PREFS, MODE_PRIVATE).edit()
            .putInt(SERVER_INDEX, (serverIndex() + 1) % SERVER_URLS.length).apply();
        mainHandler.post(this::recreate);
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
        if (exoPlayerManager != null && exoPlayerManager.isShowing()) {
            if (exoPlayerManager.handleDpadKey(event)) {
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

        if (exoPlayerManager != null && exoPlayerManager.handleBack()) {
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
        ExoPlayerManager.ChannelSelectionListener onChannelSelected,
        ExoPlayerManager.PlaybackErrorListener onPlaybackError
    ) {
        flushCookies();
        exoPlayerManager.play(url, sessionId, headers, () -> {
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
        if (exoPlayerManager != null) {
            exoPlayerManager.setChannels(channels, null);
        }
    }

    public void updateVlcCurrentChannel(String currentChannelId) {
        if (exoPlayerManager != null) {
            exoPlayerManager.setCurrentChannel(currentChannelId);
        }
    }

    public void updateVlcPlaybackStatus(String status) {
        if (exoPlayerManager != null) {
            exoPlayerManager.setPlaybackStatus(status);
        }
    }

    public boolean boostVlcPlayback() {
        return exoPlayerManager != null && exoPlayerManager.boostPlayback();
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
        if (exoPlayerManager != null) {
            if (sessionId == null) {
                exoPlayerManager.stop();
            } else {
                exoPlayerManager.stop(sessionId);
            }
        }
    }

    // Les barres Android peuvent revenir après une touche : on les masque à nouveau.
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && exoPlayerManager != null && exoPlayerManager.isShowing()) {
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            );
        }
    }

    private void restoreSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void cleanupAndExit() {
        if (exoPlayerManager != null && exoPlayerManager.isShowing()) {
            exoPlayerManager.stop();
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
        if (exoPlayerManager != null && exoPlayerManager.isShowing()) {
            exoPlayerManager.stop();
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
        // La désactivation reste persistante ; une réactivation doit être explicitement choisie.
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
        if (exoPlayerManager != null) {
            exoPlayerManager.release();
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
        if (kioskConfigured || isDefaultHome()) {
            return;
        }

        // Ne pas rouvrir les paramètres ou la demande de rôle à chaque démarrage.
        // L'utilisateur peut toujours choisir SNOT manuellement dans les paramètres Android.
        SharedPreferences prefs = getSharedPreferences(LAUNCHER_PREFS, MODE_PRIVATE);
        if (prefs.getBoolean(HOME_SETUP_PROMPTED, false)) {
            return;
        }
        prefs.edit().putBoolean(HOME_SETUP_PROMPTED, true).apply();

        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
            try {
                RoleManager roleManager = getSystemService(RoleManager.class);
                if (roleManager == null || !roleManager.isRoleAvailable(RoleManager.ROLE_HOME)) {
                    openHomeSettings();
                    return;
                }
                if (!roleManager.isRoleHeld(RoleManager.ROLE_HOME)) {
                    startActivityForResult(
                        roleManager.createRequestRoleIntent(RoleManager.ROLE_HOME),
                        REQUEST_HOME_ROLE
                    );
                }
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
            if (roleManager == null || !roleManager.isRoleHeld(RoleManager.ROLE_HOME)) {
                Toast.makeText(this,
                    "SNOT TV n'est pas encore l'application d'accueil. Vous pourrez la choisir dans les paramètres Android.",
                    Toast.LENGTH_LONG).show();
            }
        }
    }

    private void openHomeSettings() {
        try {
            Intent intent = new Intent(Settings.ACTION_HOME_SETTINGS);
            if (intent.resolveActivity(getPackageManager()) != null) {
                startActivity(intent);
                return;
            }
        } catch (RuntimeException error) {
            Log.w(TAG, "Écran des applications d'accueil indisponible.", error);
        }
        try {
            startActivity(new Intent(Settings.ACTION_SETTINGS));
        } catch (RuntimeException error) {
            Log.w(TAG, "Impossible d'ouvrir les paramètres Android.", error);
            Toast.makeText(this,
                "Ouvrez Paramètres Android > Applications par défaut > Application d'accueil, puis choisissez SNOT TV.",
                Toast.LENGTH_LONG).show();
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
        if (exoPlayerManager != null) {
            runOnUiThread(() -> {
                if (exoPlayerManager != null) {
                    exoPlayerManager.onNetworkAvailabilityChanged(available);
                }
            });
        }
    }
}
