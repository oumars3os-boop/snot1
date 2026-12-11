package com.snotv.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONException;

@CapacitorPlugin(name = "VlcPlayer")
public class VlcPlayerPlugin extends Plugin {

    @PluginMethod
    public void play(PluginCall call) {
        String url = call.getString("url");
        String sessionId = call.getString("sessionId");
        if (url == null || url.isEmpty() || sessionId == null || sessionId.isEmpty()) {
            call.reject("URL du flux ou identifiant de session manquant.");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                ((MainActivity) getActivity()).playVlc(
                    url,
                    sessionId,
                    () -> notifyListeners("closed", new JSObject()),
                    channelId -> {
                        JSObject data = new JSObject();
                        data.put("id", channelId);
                        notifyListeners("channelSelected", data);
                    }
                );
                call.resolve();
            } catch (Exception error) {
                call.reject("Impossible de démarrer la lecture VLC.", error);
            }
        });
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
}
