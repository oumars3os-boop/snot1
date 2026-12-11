package com.snotv.app;

import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AdminPrograms")
public class AdminProgramsPlugin extends Plugin {

    @PluginMethod
    public void open(PluginCall call) {
        if (getBridge() == null || getBridge().getWebView() == null) {
            call.reject("La page d’administration n’est pas disponible.");
            return;
        }

        String pageUrl = getBridge().getWebView().getUrl();
        if (pageUrl == null || pageUrl.isEmpty()) {
            call.reject("Impossible de déterminer l’adresse de l’espace admin.");
            return;
        }

        Intent intent = new Intent(getContext(), AdminProgramsActivity.class);
        intent.putExtra(AdminProgramsActivity.EXTRA_PAGE_URL, pageUrl);
        startActivityForResult(call, intent, "adminProgramsResult");
    }

    @ActivityCallback
    private void adminProgramsResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }

        JSObject response = new JSObject();
        response.put("changed", result.getResultCode() == Activity.RESULT_OK);
        call.resolve(response);
    }
}
