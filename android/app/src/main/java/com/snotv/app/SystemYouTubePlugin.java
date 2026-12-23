package com.snotv.app;

import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SystemYouTube")
public final class SystemYouTubePlugin extends Plugin {
    private static final String[] YOUTUBE_PACKAGES = {
        "com.google.android.youtube.tv",
        "com.google.android.youtube"
    };

    @PluginMethod
    public void launch(PluginCall call) {
        String videoUrl = call.getString("url");
        getActivity().runOnUiThread(() -> {
            if (videoUrl != null && !videoUrl.trim().isEmpty()) {
                String cleanUrl = videoUrl.trim();
                for (String packageName : YOUTUBE_PACKAGES) {
                    try {
                        Intent viewIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(cleanUrl));
                        viewIntent.setPackage(packageName);
                        viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        getActivity().startActivity(viewIntent);
                        JSObject result = new JSObject();
                        result.put("packageName", packageName);
                        result.put("url", cleanUrl);
                        call.resolve(result);
                        return;
                    } catch (ActivityNotFoundException | SecurityException ignored) {
                    }
                }

                try {
                    Intent viewIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(cleanUrl));
                    viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getActivity().startActivity(viewIntent);
                    JSObject result = new JSObject();
                    result.put("packageName", "system_default");
                    result.put("url", cleanUrl);
                    call.resolve(result);
                    return;
                } catch (ActivityNotFoundException | SecurityException ignored) {
                }
            }

            for (String packageName : YOUTUBE_PACKAGES) {
                Intent launchIntent = getActivity().getPackageManager()
                    .getLaunchIntentForPackage(packageName);
                if (launchIntent == null) {
                    continue;
                }

                launchIntent.setPackage(packageName);
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    getActivity().startActivity(launchIntent);
                } catch (ActivityNotFoundException | SecurityException error) {
                    continue;
                }
                JSObject result = new JSObject();
                result.put("packageName", packageName);
                call.resolve(result);
                return;
            }
            call.reject("L’application YouTube n’est pas installée sur cet appareil.");
        });
    }
}
