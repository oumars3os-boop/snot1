# Audit et corrections SNOT — 15 décembre 2026

## Périmètre du dépôt

- Web : Next.js (`src/`).
- Application Android Capacitor + libVLC : `android/` et `android/app/` (applicationId `com.snotv.app`, minSdk 22 = Android 5.1).
- Application Android TV Kotlin/Compose + Media3/ExoPlayer : `android-native-app/` (applicationId `com.snot.admin`, minSdk 23 = Android 6).

Ces deux applications Android sont distinctes : elles ne partagent ni le même package, ni le même lecteur, ni le même minimum Android.

## Changements de cette passe

- Suppression de la réactivation automatique de l'alias HOME dans `MainActivity.onCreate()`. Une désactivation explicite via la commande de sortie launcher ne sera plus annulée par le prochain démarrage de SNOT.
- Le lecteur Web Video.js recrée proprement le player sur changement de flux, gère les états `waiting` / `playing` / `error`, nettoie les listeners et le player, et configure VHS avec une demande de tampon étendue pour HLS.
- Les touches de télécommande `CH+` et `CH-` sont reliées au zapping dans l'écran Web de lecture.
- VLC natif utilise un cache live raisonnable (15 s) plutôt qu'un cache de 2 minutes qui augmenterait fortement le délai de démarrage et de zapping.
- L'application Kotlin native configure ExoPlayer avec un tampon cible maximal de 120 s, en maintenant des seuils de démarrage plus courts.
- L'écran live natif reconnaît `CH+`, `CH-`, les flèches gauche/droite pour zapper et haut/bas pour ouvrir la liste.
- L'auto-lancement initial de la chaîne favorite par défaut ne se répète pas à chaque retour vers l'onglet Direct après fermeture du lecteur.

## Limites techniques et points restant à valider

- Une demande de tampon 120 s est une cible/plafond, pas une promesse : les limites du navigateur, la mémoire, le débit, le format du flux et le serveur déterminent le tampon réellement disponible.
- VLC libVLC et ExoPlayer n'exposent pas exactement les mêmes mécanismes. Forcer 120 s de cache VLC sur un flux live serait généralement contre-productif pour le zapping.
- Android 5.0/API 21 n'est pas pris en charge par l'application Capacitor de ce dépôt (minSdk 22). Android 5.1/API 22 l'est au niveau du manifeste, sous réserve de compatibilité des dépendances/appareil. L'application Kotlin autonome commence à API 23 (Android 6).
- Un APK ordinaire ne peut pas se désigner silencieusement comme HOME par défaut. L'utilisateur doit choisir SNOT via l'interface Android, ou l'appareil doit être préconfiguré en Device Owner par l'administrateur.
- L'environnement de correction n'a pas pu accéder à Internet pour télécharger la distribution Gradle (`UnknownHostException: services.gradle.org`). `npm ci` a expiré et `tsc` échoue car des définitions/types npm locales sont incomplètes. Aucune compilation Android ou Web réussie n'est donc revendiquée.
- Aucun test de télécommande, de zapping, de buffer réel, de reprise réseau, de choix HOME ou de persistance de session sur box physique n'a été exécuté ici.

## Contrôles à exécuter avant diffusion

1. `npm ci && npm run build` à la racine.
2. `cd android && ./gradlew assembleDebug` pour Capacitor/libVLC.
3. `cd android-native-app && ./gradlew assembleDebug` pour Compose/ExoPlayer.
4. Sur box Android 5.1 / 6 / 7 / 10 / 15 : sélectionner HOME, redémarrer, désactiver le launcher, vérifier que SNOT ne se réactive pas seul.
5. Tester zapping CH+/CH-, flèches, OK, BACK, touches numériques, lecture HLS/MPEG-TS, coupure réseau, reprise, fermeture et réouverture de session.

## Correctif complémentaire — navigation télécommande dans « Mes chaînes »

- Les cartes Web/Capacitor exposent maintenant un repère de focus TV stable (`data-tv-channel-card`).
- Les flèches du D-pad déplacent le focus spatialement entre les cartes visibles, font défiler la grille et ne demandent plus de cliquer d'abord avec une souris.
- Dans le lecteur natif Kotlin, Haut/Bas ouvrent le panneau puis déplacent réellement la sélection de chaîne et font défiler la LazyColumn ; OK/Entrée lance la chaîne sélectionnée.
- La sélection visuelle suit l'index de la liste, y compris lorsque la liste est filtrée.

Validation effectuée : revue des modifications et vérification des chemins de navigation dans les sources. La vérification TypeScript complète reste bloquée par des définitions de types manquantes dans `node_modules` (`@types/node`, React, pg, etc.) ; aucune compilation APK ni validation sur téléviseur physique n'est revendiquée.
