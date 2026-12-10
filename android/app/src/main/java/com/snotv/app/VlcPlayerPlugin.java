package com.snotv.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "VlcPlayer")
public class VlcPlayerPlugin extends Plugin {

    @PluginMethod
    public void play(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("URL du flux manquante.");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                ((MainActivity) getActivity()).playVlc(url, () -> notifyListeners("closed", new JSObject()));
                call.resolve();
            } catch (Exception error) {
                call.reject("Impossible de démarrer la lecture VLC.", error);
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            ((MainActivity) getActivity()).closeVlc();
            call.resolve();
        });
    }
}
