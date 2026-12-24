package com.snotv.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ServerSwitch")
public final class ServerSwitchPlugin extends Plugin {
    @PluginMethod
    public void choose(PluginCall call) {
        String url = call.getString("url", "");
        call.resolve();
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity) {
                ((MainActivity) getActivity()).chooseServer(url);
            }
        });
    }

    @PluginMethod
    public void use(PluginCall call) {
        String url = call.getString("url");
        call.resolve();
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity) {
                ((MainActivity) getActivity()).useServer(url);
            }
        });
    }
}
