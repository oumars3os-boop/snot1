package com.snotv.app;

import android.webkit.CookieManager;
import android.webkit.WebView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AuthSessionBridge")
public final class AuthSessionBridgePlugin extends Plugin {

    @PluginMethod
    public void flushAndVerifySessionCookie(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            WebView webView = getBridge() == null ? null : getBridge().getWebView();
            if (webView == null || webView.getUrl() == null) {
                call.reject("La WebView d’authentification n’est pas disponible.");
                return;
            }

            CookieManager cookies = CookieManager.getInstance();
            cookies.setAcceptCookie(true);
            cookies.flush();
            String storedCookies = cookies.getCookie(webView.getUrl());
            boolean present = false;
            if (storedCookies != null) {
                for (String cookie : storedCookies.split(";")) {
                    if (cookie.trim().startsWith("snot_token=")) {
                        present = true;
                        break;
                    }
                }
            }

            JSObject result = new JSObject();
            result.put("sessionCookiePresent", present);
            call.resolve(result);
        });
    }
}
