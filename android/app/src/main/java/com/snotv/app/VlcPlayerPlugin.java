package com.snotv.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONException;
import java.util.HashMap;
import java.util.Map;

@CapacitorPlugin(name = "VlcPlayer")
public class VlcPlayerPlugin extends Plugin {

    @PluginMethod
    public void play(PluginCall call) {
        String url = call.getString("url");
        String sessionId = call.getString("sessionId");
        if (url == null || url.trim().isEmpty()) {
            call.reject("URL du flux manquante.");
            return;
        }
        if (sessionId == null || sessionId.trim().isEmpty()) {
            call.reject("Identifiant de lecture manquant.");
            return;
        }

        Map<String, String> headers = new HashMap<>();
        org.json.JSONObject rawHeaders = call.getObject("headers");
        if (rawHeaders != null) {
            copyHeader(rawHeaders, headers, "userAgent");
            copyHeader(rawHeaders, headers, "referer");
            copyHeader(rawHeaders, headers, "cookie");
            copyHeader(rawHeaders, headers, "authorization");
        }

        getActivity().runOnUiThread(() -> {
            try {
                ((MainActivity) getActivity()).playVlc(
                    url,
                    sessionId,
                    headers,
                    () -> notifyListeners("closed", new JSObject()),
                    channelId -> {
                        JSObject data = new JSObject();
                        data.put("id", channelId);
                        notifyListeners("channelSelected", data);
                    },
                    (failedSessionId, message) -> {
                        JSObject data = new JSObject();
                        data.put("sessionId", failedSessionId);
                        data.put("message", message);
                        notifyListeners("playbackError", data);
                    }
                );
                call.resolve();
            } catch (Exception error) {
                call.reject("Impossible de démarrer VLC pour cette URL.", error);
            }
        });
    }

    private void copyHeader(
        org.json.JSONObject source,
        Map<String, String> destination,
        String key
    ) {
        String value = source.optString(key, "").trim();
        if (!value.isEmpty()) {
            destination.put(key.toLowerCase(java.util.Locale.ROOT), value);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        String sessionId = call.getString("sessionId");
        getActivity().runOnUiThread(() -> {
            ((MainActivity) getActivity()).closeVlc(sessionId);
            call.resolve();
        });
    }

    @PluginMethod
    public void setChannels(PluginCall call) {
        String rawChannels = call.getString("channels");
        if (rawChannels == null) {
            call.reject("La liste des chaînes est manquante.");
            return;
        }
        try {
            JSONArray channels = new JSONArray(rawChannels);
            getActivity().runOnUiThread(() -> {
                try {
                    ((MainActivity) getActivity()).updateVlcChannels(channels);
                    call.resolve();
                } catch (JSONException error) {
                    call.reject("Impossible de charger la liste des chaînes.", error);
                }
            });
        } catch (JSONException error) {
            call.reject("La liste des chaînes est invalide.", error);
        }
    }

    @PluginMethod
    public void setCurrentChannel(PluginCall call) {
        String channelId = call.getString("channelId");
        if (channelId == null) {
            call.reject("L’identifiant de chaîne est manquant.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            ((MainActivity) getActivity()).updateVlcCurrentChannel(channelId);
            call.resolve();
        });
    }

    @PluginMethod
    public void setPlaybackStatus(PluginCall call) {
        String status = call.getString("status", "");
        getActivity().runOnUiThread(() -> {
            ((MainActivity) getActivity()).updateVlcPlaybackStatus(status);
            call.resolve();
        });
    }

    @PluginMethod
    public void boostPlayback(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (((MainActivity) getActivity()).boostVlcPlayback()) {
                call.resolve();
            } else {
                call.reject("Le lecteur n'est pas actif ou le réseau est indisponible.");
            }
        });
    }
}
