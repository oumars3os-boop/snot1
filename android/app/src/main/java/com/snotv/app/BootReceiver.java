package com.snotv.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()) ||
                "android.intent.action.QUICKBOOT_POWERON".equals(intent.getAction()))) {

            // Lancement de l'application ou d'un service en arrière-plan au démarrage du système
            Intent serviceIntent = new Intent(context, MainActivity.class);
            serviceIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            // Sur Android 10+ (API 29+), le lancement d'activités depuis le background est restreint,
            // on peut lancer une Activity ou démarrer un Foreground Service selon le besoin IPTV.
            try {
                context.startActivity(serviceIntent);
            } catch (Exception e) {
                e.printStackTrace();
            }
        }
    }
}
